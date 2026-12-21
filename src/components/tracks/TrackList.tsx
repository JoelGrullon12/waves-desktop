import { ArrowDown, ArrowUp, Clock, Heart, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { ContentBadges } from "@/components/media/ContentBadges";
import { ArtistLinks } from "@/components/tracks/ArtistLinks";
import { TrackContextMenu } from "@/components/tracks/TrackContextMenu";
import { formatDuration } from "@/lib/format";
import { PREFERENCE_KEYS, readBooleanPreference } from "@/lib/preferences";
import { artworkUrl } from "@/lib/tidalImage";
import { EMPTY_SELECTION, selectedInOrder, selectTrack, type TrackSelection } from "@/lib/trackSelection";
import {
  sortAfterHeaderClick,
  sortedColumn,
  type TrackColumn,
  type TrackSort,
} from "@/lib/trackSort";
import { cn } from "@/lib/utils";
import { useLikedStore, useIsLiked } from "@/store/likedStore";
import { usePlayerStore } from "@/store/playerStore";
import { usePreferencesStore } from "@/store/preferencesStore";
import { useQueueStore, type PlaybackSource } from "@/store/queueStore";
import type { Track } from "@/types/track";

interface TrackListProps {
  tracks: Track[];
  source: PlaybackSource;
  // When the rendered `tracks` are a window over a larger list (e.g. the liked
  // library is sliced for virtual scrolling), the rows must still start playback
  // from the FULL list, at the clicked track's real position. `tracks` stays the
  // visible window; `queueTracks` is what playQueue receives.
  queueTracks?: Track[];
  // Replaces the default "queue `queueTracks ?? tracks`" when a row is played,
  // for lists whose full content may still be loading.
  onPlayTrack?: (track: Track) => void;
  // The hearts are hidden in the liked-songs list, where every row is liked.
  showLikeButton?: boolean;
  // Extra text per track shown after the artists (play count, playlists...).
  detailByTrackId?: ReadonlyMap<string, string>;
  // An extra column after the album (the playlists of a search result).
  extraColumnByTrackId?: ReadonlyMap<string, ReactNode>;
  // The playlist the list shows, and what removing rows from it does (only
  // for playlists the user owns).
  fromPlaylistId?: string;
  onRemoveFromPlaylist?: (tracks: Track[]) => void;
  // A header row whose column names sort the list (see trackSort.ts):
  // `sort` is the current order and `defaultSort` the list's own.
  sort?: TrackSort;
  defaultSort?: TrackSort;
  onSortChange?: (sort: TrackSort) => void;
  // Lists Waves keeps counts for get a Plays column.
  playCountByTrackId?: ReadonlyMap<string, number>;
}

interface ColumnLayout {
  hasExtraColumn: boolean;
  hasPlaysColumn: boolean;
  showLikeButton: boolean;
}

// One template shared by the header and every row, so they line up.
function gridStyle({ hasExtraColumn, hasPlaysColumn, showLikeButton }: ColumnLayout): CSSProperties {
  const columns = [
    "2rem",
    "minmax(0,1fr)",
    hasExtraColumn ? "minmax(0,0.5fr)" : "minmax(0,0.6fr)",
    hasExtraColumn ? "minmax(0,0.7fr)" : null,
    hasPlaysColumn ? "3.5rem" : null,
    "3rem",
    showLikeButton ? "2.25rem" : null,
  ];
  return { gridTemplateColumns: columns.filter(Boolean).join(" ") };
}

const HEADER_BUTTON_CLASS =
  "inline-flex min-w-0 items-center gap-1 rounded px-0.5 text-xs font-medium tracking-wide text-muted-foreground uppercase outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

function TrackListHeader({
  layout,
  sort,
  defaultSort,
  onSortChange,
}: {
  layout: ColumnLayout;
  sort: TrackSort;
  defaultSort: TrackSort;
  onSortChange: (sort: TrackSort) => void;
}) {
  const active = sortedColumn(sort, defaultSort);
  const header = (column: TrackColumn, label: ReactNode, title: string, className?: string) => {
    const isActive = active?.column === column;
    const Arrow = active?.descending ? ArrowDown : ArrowUp;
    return (
      <button
        type="button"
        title={`Sort by ${title}`}
        aria-label={`Sort by ${title}`}
        onClick={() => onSortChange(sortAfterHeaderClick(sort, column, defaultSort))}
        className={cn(HEADER_BUTTON_CLASS, isActive && "text-foreground", className)}
        data-sort-column={column}
        data-sorted={isActive ? (active.descending ? "descending" : "ascending") : undefined}
      >
        <span className="truncate">{label}</span>
        {isActive && <Arrow className="size-3 shrink-0" aria-hidden />}
      </button>
    );
  };
  const titleLabel = sort.key === "artist" ? "Artist" : "Title";
  return (
    <div
      className="sticky top-0 z-[1] mb-1 grid items-center gap-2 border-b bg-background px-2 py-1.5"
      style={gridStyle(layout)}
      data-testid="track-list-header"
    >
      <div className="flex justify-center">{header("number", "#", "the list's order")}</div>
      {header("title", titleLabel, "title, then artist", "justify-self-start")}
      {header("album", "Album", "album", "justify-self-start")}
      {layout.hasExtraColumn && <span />}
      {layout.hasPlaysColumn && header("plays", "Plays", "plays", "justify-self-end")}
      {header("duration", <Clock className="size-3.5" aria-label="Duration" />, "duration", "justify-self-end")}
      {layout.showLikeButton && <span />}
    </div>
  );
}

// What a click on the row itself (not on a button or link inside it) means.
function isRowClick(event: MouseEvent<HTMLElement>): boolean {
  return !(event.target as HTMLElement).closest("button, a, input");
}

interface TrackRowProps {
  track: Track;
  index: number;
  tracks: Track[];
  queueTracks?: Track[];
  onPlayTrack?: (track: Track) => void;
  source: PlaybackSource;
  showLikeButton: boolean;
  detail?: string;
  hasExtraColumn: boolean;
  extraColumn?: ReactNode;
  // undefined when the list has no Plays column.
  playCount?: number;
  layout: ColumnLayout;
  isSelected: boolean;
  onSelect: (event: MouseEvent<HTMLElement>) => void;
  // Every selected row when this one is part of a selection of two or more.
  selection?: Track[];
  fromPlaylistId?: string;
  onRemoveFromPlaylist?: (tracks: Track[]) => void;
}

function TrackRow({
  track,
  index,
  tracks,
  queueTracks,
  onPlayTrack,
  source,
  showLikeButton,
  detail,
  hasExtraColumn,
  extraColumn,
  playCount,
  layout,
  isSelected,
  onSelect,
  selection,
  fromPlaylistId,
  onRemoveFromPlaylist,
}: TrackRowProps) {
  const playQueue = usePlayerStore((state) => state.playQueue);
  const isCurrent = usePlayerStore((state) => state.currentTrack?.id === track.id);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const currentQueueId = useQueueStore((state) => state.source?.sourceId);
  const isLiked = useIsLiked(track.id);
  const setLiked = useLikedStore((state) => state.setLiked);
  const showNotice = usePlayerStore((state) => state.showNotice);

  const isPlayingThisTrack = isCurrent && isPlaying && currentQueueId === source.sourceId;
  const artwork = track.album?.cover ? artworkUrl(track.album.cover, 96) : undefined;


  // Target the full list for the queue; if a window is provided, resolve the
  // clicked track's real index inside it (by id, so the visible order stands).
  const playFromRow = () => {
    if (onPlayTrack) {
      onPlayTrack(track);
      return;
    }
    const queue = queueTracks ?? tracks;
    const startIndex = queueTracks
      ? Math.max(0, queue.findIndex((trackItem) => trackItem.id === track.id))
      : index;
    void playQueue(queue, startIndex, source);
  };

  const toggleLiked = async () => {
    const result = await setLiked(track, !isLiked);
    if (!result.success) showNotice(`Could not update your library: ${result.error}`);
  };

  return (
    <TrackContextMenu
      track={track}
      onPlay={playFromRow}
      selection={selection}
      fromPlaylistId={fromPlaylistId}
      onRemoveFromPlaylist={onRemoveFromPlaylist}
    >
      <div
        className={cn(
          "group grid items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors select-none",
          isSelected ? "bg-primary/10 hover:bg-primary/15" : "hover:bg-muted",
        )}
        style={gridStyle(layout)}
        data-track-id={track.id}
        data-selected={isSelected || undefined}
        aria-selected={isSelected}
        // A click selects (Ctrl/Shift for more); a double click plays from
        // here. A single click never replaces the queue.
        onClick={(event) => {
          if (isRowClick(event)) onSelect(event);
        }}
        onDoubleClick={(event) => {
          if (isRowClick(event)) playFromRow();
        }}
        // Right-clicking outside the selection acts on that row alone.
        onContextMenu={(event) => {
          if (!isSelected) onSelect(event);
        }}
      >
        <button
          type="button"
          aria-label={`Play ${track.title}`}
          title={`Play ${track.title}`}
          data-testid="track-play"
          className="flex h-7 items-center justify-center rounded-md text-xs tabular-nums text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={playFromRow}
        >
          <span className="contents group-hover:hidden group-focus-within:hidden">
            {isPlayingThisTrack ? (
              <Pause className="size-3.5 text-primary" aria-hidden />
            ) : isCurrent ? (
              <span className="flex size-3.5 items-center justify-center">
                <span className="size-1.5 rounded-full bg-primary" />
              </span>
            ) : (
              <span>{index + 1}</span>
            )}
          </span>
          <Play
            className="hidden size-4 fill-current text-foreground group-hover:block group-focus-within:block"
            aria-hidden
          />
        </button>

        <div className="flex min-w-0 items-center gap-3">
          {artwork ? (
            <img
              src={artwork}
              alt={`${track.album?.title ?? "Album"} artwork`}
              className="h-10 w-10 rounded object-cover"
              loading="lazy"
            />
          ) : (
            <div className="h-10 w-10 rounded bg-muted" />
          )}
          <div className="min-w-0">
            <p className="flex min-w-0 items-center gap-1.5">
              <span className={`truncate font-medium ${isCurrent ? "text-primary" : "text-foreground"}`}>
                {track.title}
              </span>
              <ContentBadges isExplicit={track.isExplicit} isAiGenerated={track.isAiGenerated} />
            </p>
            <p className="truncate text-xs text-muted-foreground">
              <ArtistLinks artists={track.artists} />
              {detail && <span data-testid="track-detail"> · {detail}</span>}
            </p>
          </div>
        </div>

        <p className="truncate text-xs text-muted-foreground">
          {track.album?.id ? (
            <Link
              to={`/albums/${track.album.id}`}
              className="hover:text-foreground hover:underline"
            >
              {track.album.title}
            </Link>
          ) : (
            track.album?.title
          )}
        </p>

        {hasExtraColumn && <div className="min-w-0">{extraColumn}</div>}

        {layout.hasPlaysColumn && (
          <p className="text-right text-xs tabular-nums text-muted-foreground" data-testid="track-plays">
            {playCount ?? ""}
          </p>
        )}

        <p className="text-right text-xs tabular-nums text-muted-foreground">
          {formatDuration(track.duration)}
        </p>

        {showLikeButton && (
          <button
            type="button"
            className="flex items-center justify-center rounded-md p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={isLiked ? "Remove from library" : "Add to library"}
            aria-label={isLiked ? "Remove from library" : "Add to library"}
            aria-pressed={isLiked}
            onClick={() => void toggleLiked()}
          >
            <Heart
              className={`size-4 transition-colors ${
                isLiked
                  ? "fill-current text-primary"
                  : "text-muted-foreground hover:text-primary"
              }`}
              aria-hidden
            />
          </button>
        )}
      </div>
    </TrackContextMenu>
  );
}

export function TrackList({
  tracks,
  source,
  queueTracks,
  onPlayTrack,
  showLikeButton = true,
  detailByTrackId,
  extraColumnByTrackId,
  fromPlaylistId,
  onRemoveFromPlaylist,
  sort,
  defaultSort,
  onSortChange,
  playCountByTrackId,
}: TrackListProps) {
  const isPlaysColumnShown = usePreferencesStore((state) =>
    readBooleanPreference(state.values, PREFERENCE_KEYS.showPlaysColumn, true),
  );
  const playCounts = isPlaysColumnShown ? playCountByTrackId : undefined;
  const layout: ColumnLayout = {
    hasExtraColumn: extraColumnByTrackId !== undefined,
    hasPlaysColumn: playCounts !== undefined,
    showLikeButton,
  };
  const loadLikedIds = useLikedStore((state) => state.load);
  const [selection, setSelection] = useState<TrackSelection>(EMPTY_SELECTION);
  const orderedIds = useMemo(() => tracks.map((track) => track.id), [tracks]);
  const selectedTracks = useMemo(() => selectedInOrder(tracks, selection), [tracks, selection]);
  const hasSelection = selection.selectedIds.size > 0;

  // Escape clears the selection.
  useEffect(() => {
    if (!hasSelection) return;
    const clearOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelection(EMPTY_SELECTION);
    };
    window.addEventListener("keydown", clearOnEscape);
    return () => window.removeEventListener("keydown", clearOnEscape);
  }, [hasSelection]);

  const selectRow = (trackId: string, event: MouseEvent<HTMLElement>) => {
    const isRange = event.shiftKey && event.type === "click";
    const isToggle = (event.ctrlKey || event.metaKey) && event.type === "click";
    setSelection((current) => selectTrack(current, { trackId, isToggle, isRange }, orderedIds));
  };

  const removeFromPlaylist = onRemoveFromPlaylist
    ? (removed: Track[]) => {
        setSelection(EMPTY_SELECTION);
        onRemoveFromPlaylist(removed);
      }
    : undefined;

  // Kick off the background likes walk once: the hearts and the context menu
  // both need to know which tracks are liked.
  useEffect(() => {
    void loadLikedIds().catch(() => {
      // A failed walk leaves the tracks as unliked; a later mount retries.
    });
  }, [loadLikedIds]);

  if (tracks.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No tracks found.</p>;
  }

  return (
    <div className="flex flex-col gap-0.5">
      {sort && defaultSort && onSortChange && (
        <TrackListHeader layout={layout} sort={sort} defaultSort={defaultSort} onSortChange={onSortChange} />
      )}
      {tracks.map((track, index) => (
        <TrackRow
          key={track.id}
          track={track}
          index={index}
          tracks={tracks}
          queueTracks={queueTracks}
          onPlayTrack={onPlayTrack}
          source={source}
          showLikeButton={showLikeButton}
          detail={detailByTrackId?.get(track.id)}
          hasExtraColumn={extraColumnByTrackId !== undefined}
          extraColumn={extraColumnByTrackId?.get(track.id)}
          playCount={playCounts ? (playCounts.get(track.id) ?? 0) : undefined}
          layout={layout}
          isSelected={selection.selectedIds.has(track.id)}
          onSelect={(event) => selectRow(track.id, event)}
          selection={
            selection.selectedIds.has(track.id) && selectedTracks.length > 1 ? selectedTracks : undefined
          }
          fromPlaylistId={fromPlaylistId}
          onRemoveFromPlaylist={removeFromPlaylist}
        />
      ))}
    </div>
  );
}