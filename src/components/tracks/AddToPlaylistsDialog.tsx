import { Dialog } from "@base-ui/react/dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  membershipState,
  plannedChanges,
  tracksMissingFrom,
  type MembershipState,
  type MembershipsByTrack,
} from "@/lib/playlistMembership";
import { tidalCatalogService } from "@/services/tidalCatalogService";
import { useIsCacheReady } from "@/store/cacheStore";
import { usePlayerStore } from "@/store/playerStore";
import { usePlaylistDialogStore } from "@/store/playlistDialogStore";
import type { PlaylistSummary } from "@/types/media";
import type { Track } from "@/types/track";

// Only playlists made by a user can be edited; editorial playlists and mixes
// saved to the library are read-only.
const EDITABLE_PLAYLIST_TYPE = "USER";
const MAX_PLAYLIST_NAME_LENGTH = 100;

function describeTracks(tracks: Track[]): string {
  return tracks.length === 1 ? `"${tracks[0].title}"` : `${tracks.length} songs`;
}

function countLabel(count: number): string {
  return count === 1 ? "1 playlist" : `${count} playlists`;
}

// Lets the user tick or untick any number of playlists and applies it all
// with one button; a new playlist can be made from here too. With the local
// copy of the library the dialog knows which playlists hold the tracks, and
// unticking one removes them from it. Without it, only the playlist the tracks
// came from is known (shown ticked and locked) and the dialog only adds.
export function AddToPlaylistsDialog() {
  const tracks = usePlaylistDialogStore((state) => state.tracks);
  const options = usePlaylistDialogStore((state) => state.options);
  const close = usePlaylistDialogStore((state) => state.close);
  const showNotice = usePlayerStore((state) => state.showNotice);
  const queryClient = useQueryClient();
  // Only the playlists whose checkbox the user changed.
  const [wanted, setWanted] = useState<Map<string, boolean>>(new Map());
  const [filter, setFilter] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [failures, setFailures] = useState<string[]>([]);
  const [newName, setNewName] = useState("");
  const [isNaming, setIsNaming] = useState(false);
  const newNameRef = useRef<HTMLInputElement | null>(null);
  const isOpen = tracks !== null;

  const playlistsQuery = useQuery({
    queryKey: ["user-playlists"],
    queryFn: async (): Promise<PlaylistSummary[]> => {
      const result = await tidalCatalogService.getUserPlaylists();
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    enabled: isOpen,
    // Shown from the cache at once and refreshed on every opening, so a
    // playlist created a moment ago (here or in another TIDAL app) is listed.
    staleTime: 0,
  });

  const isCacheReady = useIsCacheReady();
  const trackIds = useMemo(() => (tracks ?? []).map((track) => track.id), [tracks]);
  const membershipsQuery = useQuery({
    queryKey: ["cache-memberships", trackIds],
    queryFn: () => window.api.getCacheMemberships(trackIds),
    enabled: isOpen && isCacheReady && trackIds.length > 0,
    staleTime: 0,
  });
  const memberships = useMemo((): MembershipsByTrack => {
    if (!isCacheReady || !membershipsQuery.data) return null;
    return new Map(
      Object.entries(membershipsQuery.data).map(([trackId, membership]) => [
        trackId,
        new Set(membership.playlists.map((playlist) => playlist.id)),
      ]),
    );
  }, [isCacheReady, membershipsQuery.data]);
  const canRemove = memberships !== null;
  const stateOf = (playlistId: string): MembershipState =>
    membershipState(playlistId, trackIds, memberships, options.fromPlaylistId);

  // Every opening starts clean (reset while rendering, so the "new playlist"
  // field exists before the dialog picks what to focus).
  const [openedFor, setOpenedFor] = useState<Track[] | null>(null);
  if (tracks !== openedFor) {
    setOpenedFor(tracks);
    setWanted(new Map());
    setFilter("");
    setFailures([]);
    setNewName("");
    setIsNaming(options.startWithNewPlaylist === true);
  }
  useEffect(() => {
    if (isNaming) newNameRef.current?.focus();
  }, [isNaming]);

  const editablePlaylists = useMemo(
    () =>
      (playlistsQuery.data ?? []).filter(
        (playlist) => playlist.playlistType === EDITABLE_PLAYLIST_TYPE,
      ),
    [playlistsQuery.data],
  );
  const visiblePlaylists = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return editablePlaylists;
    return editablePlaylists.filter((playlist) => playlist.title.toLowerCase().includes(needle));
  }, [editablePlaylists, filter]);

  const changes = plannedChanges(wanted, stateOf);
  const addCount = changes.filter((change) => change.change === "add").length;
  const removeCount = changes.length - addCount;

  const toggle = (playlistId: string, isChecked: boolean) => {
    setWanted((current) => {
      const next = new Map(current);
      next.set(playlistId, !isChecked);
      return next;
    });
  };

  const refreshPlaylists = (playlistIds: string[]) => {
    void queryClient.invalidateQueries({ queryKey: ["user-playlists"] });
    void queryClient.invalidateQueries({ queryKey: ["cache-memberships"] });
    for (const playlistId of playlistIds) {
      void queryClient.invalidateQueries({ queryKey: ["media-detail", "playlist", "", playlistId] });
      void queryClient.invalidateQueries({ queryKey: ["media-tracks", "playlist", "", playlistId] });
    }
  };

  const save = async () => {
    if (!tracks || changes.length === 0) return;
    setIsSaving(true);
    setFailures([]);
    const failed: string[] = [];
    const changedIds: string[] = [];
    let added = 0;
    let removed = 0;
    // One playlist at a time: TIDAL rate-limits bursts of writes.
    for (const { playlistId, change } of changes) {
      const playlist = editablePlaylists.find((item) => item.id === playlistId);
      if (!playlist) continue;
      const result =
        change === "add"
          ? await tidalCatalogService.addTracksToPlaylist(
              playlistId,
              tracksMissingFrom(playlistId, trackIds, memberships, options.fromPlaylistId),
            )
          : await tidalCatalogService.removeTracksFromPlaylist(
              playlistId,
              // A row id only belongs to the playlist the tracks came from.
              tracks.map((track) =>
                playlistId === options.fromPlaylistId ? track : { ...track, playlistItemId: undefined },
              ),
            );
      if (result.success) {
        changedIds.push(playlistId);
        if (change === "add") added += 1;
        else removed += 1;
      } else {
        failed.push(playlist.title);
      }
    }
    setIsSaving(false);
    if (changedIds.length > 0) refreshPlaylists(changedIds);

    if (failed.length > 0) {
      // Keep the dialog open with only the failed playlists pending, to retry.
      setFailures(failed);
      setWanted(
        new Map(
          [...wanted].filter(([playlistId]) =>
            failed.includes(editablePlaylists.find((item) => item.id === playlistId)?.title ?? ""),
          ),
        ),
      );
      return;
    }
    const parts = [
      added > 0 ? `added ${describeTracks(tracks)} to ${countLabel(added)}` : null,
      removed > 0 ? `removed ${added > 0 ? "them" : describeTracks(tracks)} from ${countLabel(removed)}` : null,
    ].filter((part): part is string => part !== null);
    const message = parts.join(" and ");
    showNotice(message.charAt(0).toUpperCase() + message.slice(1));
    close();
  };

  const createWithTracks = async (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (!tracks || name === "") return;
    setIsSaving(true);
    setFailures([]);
    const created = await tidalCatalogService.createPlaylist(name);
    if (!created.success) {
      setIsSaving(false);
      setFailures([`new playlist "${name}" (${created.error})`]);
      return;
    }
    // TIDAL takes a moment to list a new playlist, so it is added to the
    // cached list by hand.
    queryClient.setQueryData<PlaylistSummary[]>(["user-playlists"], (current) => [
      created.data,
      ...(current ?? []),
    ]);
    const added = await tidalCatalogService.addTracksToPlaylist(created.data.id, trackIds);
    setIsSaving(false);
    if (!added.success) {
      setFailures([`"${name}" was created but the songs could not be added (${added.error})`]);
      return;
    }
    showNotice(`Created "${name}" with ${describeTracks(tracks)}`);
    close();
  };

  const heading =
    tracks && tracks.length === 1
      ? `Add "${tracks[0].title}" to playlists`
      : `Add ${tracks?.length ?? 0} songs to playlists`;
  const buttonLabel = removeCount > 0 && addCount === 0 ? "Remove" : removeCount > 0 ? "Save" : "Add";

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && !isSaving && close()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Popup
          data-testid="add-to-playlists-dialog"
          initialFocus={options.startWithNewPlaylist ? newNameRef : undefined}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[80vh] w-[26rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-popover text-popover-foreground shadow-lg outline-none"
        >
          <div className="border-b border-border px-4 py-3">
            <Dialog.Title className="truncate text-sm font-semibold">{heading}</Dialog.Title>
            <input
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Filter playlists"
              aria-label="Filter playlists"
              className="mt-2 h-8 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring"
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {isNaming ? (
              <form
                className="mb-1 flex items-center gap-2 px-2 py-1.5"
                onSubmit={(event) => void createWithTracks(event)}
                data-testid="new-playlist-form"
              >
                <input
                  ref={newNameRef}
                  type="text"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      setIsNaming(false);
                    }
                  }}
                  placeholder="New playlist name"
                  aria-label="New playlist name"
                  maxLength={MAX_PLAYLIST_NAME_LENGTH}
                  disabled={isSaving}
                  className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring"
                />
                <Button type="submit" size="sm" disabled={isSaving || newName.trim() === ""}>
                  {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  Create
                </Button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setIsNaming(true)}
                disabled={isSaving}
                data-testid="new-playlist"
                className="mb-1 flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-muted"
              >
                <Plus className="size-4 text-muted-foreground" aria-hidden />
                New playlist
              </button>
            )}
            {playlistsQuery.isPending && (
              <div className="flex justify-center py-8">
                <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
              </div>
            )}
            {playlistsQuery.isError && (
              <p role="alert" className="px-2 py-6 text-center text-sm text-destructive">
                Could not load your playlists: {playlistsQuery.error.message}
              </p>
            )}
            {playlistsQuery.isSuccess && visiblePlaylists.length === 0 && (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">
                {editablePlaylists.length === 0
                  ? "You have no playlists of your own yet."
                  : "No playlist matches the filter."}
              </p>
            )}
            {visiblePlaylists.map((playlist) => {
              const state = stateOf(playlist.id);
              const choice = wanted.get(playlist.id);
              const isChecked = choice ?? state === "all";
              const isPartial = choice === undefined && state === "some";
              // Without the local copy nothing can be removed here: a playlist
              // known to hold the tracks stays ticked.
              const isLocked = !canRemove && state === "all";
              return (
                <label
                  key={playlist.id}
                  className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted has-[:disabled]:cursor-default"
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    ref={(input) => {
                      if (input) input.indeterminate = isPartial;
                    }}
                    onChange={() => toggle(playlist.id, isChecked)}
                    disabled={isSaving || isLocked}
                    className="size-4 accent-primary"
                  />
                  <span className="min-w-0 flex-1 truncate">{playlist.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {choice === false && (state === "all" || state === "some")
                      ? "Will be removed"
                      : state === "all"
                        ? "Already added"
                        : state === "some"
                          ? "Some added"
                          : playlist.numberOfItems}
                  </span>
                </label>
              );
            })}
          </div>

          {failures.length > 0 && (
            <p role="alert" className="border-t border-border px-4 py-2 text-xs text-destructive">
              Could not update: {failures.join(", ")}. They are still marked so you can retry.
            </p>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
            <span className="text-xs text-muted-foreground">
              {changes.length === 0
                ? canRemove
                  ? "Tick to add, untick to remove"
                  : "Tick the playlists to add to"
                : [addCount > 0 ? `${addCount} to add` : null, removeCount > 0 ? `${removeCount} to remove` : null]
                    .filter(Boolean)
                    .join(" · ")}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={close} disabled={isSaving}>
                Cancel
              </Button>
              <Button onClick={() => void save()} disabled={changes.length === 0 || isSaving}>
                {isSaving && !isNaming && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {buttonLabel}
              </Button>
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
