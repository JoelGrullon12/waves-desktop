import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router";
import { playCountLabel } from "@/hooks/useTopPlayedTracks";
import { errorMessage } from "@/lib/logger";
import { settingsPath } from "@/lib/settingsTabs";
import { useIsCacheReady } from "@/store/cacheStore";
import { useIsLiked } from "@/store/likedStore";
import type { Track, TrackCredit } from "@/types/track";

// Lyrics and credits rarely change; a track heard again reuses them.
export const DETAIL_STALE_MS = 60 * 60 * 1000;

function SectionTitle({ children }: { children: string }) {
  return <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h3>;
}

// Credits grouped by role, in the order TIDAL lists them.
export function CreditsList({ credits, onNavigate }: { credits: TrackCredit[]; onNavigate?: () => void }) {
  const byRole = useMemo(() => {
    const groups = new Map<string, TrackCredit[]>();
    for (const credit of credits) {
      const group = groups.get(credit.role) ?? [];
      if (!group.some((existing) => existing.name === credit.name)) group.push(credit);
      groups.set(credit.role, group);
    }
    return [...groups];
  }, [credits]);

  return (
    <dl className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm" data-testid="credits-list">
      {byRole.map(([role, people]) => (
        <div key={role} className="contents">
          <dt className="truncate text-muted-foreground">{role}</dt>
          <dd className="min-w-0">
            {people.map((person, position) => (
              <span key={person.name}>
                {position > 0 && ", "}
                {person.artistId ? (
                  <Link to={`/artists/${person.artistId}`} className="hover:underline" onClick={onNavigate}>
                    {person.name}
                  </Link>
                ) : (
                  person.name
                )}
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// What Waves knows about a track besides its lyrics: your plays, your
// playlists and its credits. Shown in "Now playing" and in "Song info".
export function TrackInfo({ track, onNavigate }: { track: Track; onNavigate: () => void }) {
  const isCacheReady = useIsCacheReady();
  const isLiked = useIsLiked(track.id);
  const playCountQuery = useQuery({
    queryKey: ["play-counts", [track.id]],
    queryFn: () => window.api.getPlayCounts([track.id]),
    staleTime: 0,
  });
  const membershipQuery = useQuery({
    queryKey: ["cache-memberships", track.id],
    queryFn: () => window.api.getCacheMemberships([track.id]),
    enabled: isCacheReady,
  });
  const creditsQuery = useQuery({
    queryKey: ["track-credits", track.id],
    queryFn: () => window.api.getTrackCredits(track.id),
    staleTime: DETAIL_STALE_MS,
    retry: false,
  });
  const playlists = membershipQuery.data?.[track.id]?.playlists ?? [];
  const playCount = playCountQuery.data?.[track.id] ?? 0;

  return (
    <div className="flex flex-col gap-6" data-testid="now-playing-info">
      <section>
        <SectionTitle>Your listening</SectionTitle>
        <p className="text-sm" data-testid="now-playing-play-count">
          {playCountLabel(playCount)}
          {isLiked ? " · In your liked songs" : ""}
        </p>
      </section>

      <section>
        <SectionTitle>In your playlists</SectionTitle>
        {!isCacheReady ? (
          <p className="text-sm text-muted-foreground">
            Turn on the local library copy in{" "}
            <Link to={settingsPath("advanced")} className="text-primary hover:underline" onClick={onNavigate}>
              Settings
            </Link>{" "}
            to see which playlists have this track.
          </p>
        ) : playlists.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not in any of your playlists.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5" data-testid="now-playing-playlists">
            {playlists.map((playlist) => (
              <li key={playlist.id}>
                <Link
                  to={`/playlists/${playlist.id}`}
                  onClick={onNavigate}
                  className="inline-block rounded-full border px-2.5 py-0.5 text-sm hover:bg-muted"
                >
                  {playlist.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle>Credits</SectionTitle>
        {creditsQuery.isPending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />}
        {creditsQuery.isError && (
          <p className="text-sm text-muted-foreground">Could not load the credits: {errorMessage(creditsQuery.error)}</p>
        )}
        {creditsQuery.data && creditsQuery.data.length === 0 && (
          <p className="text-sm text-muted-foreground">TIDAL has no credits for this track.</p>
        )}
        {creditsQuery.data && creditsQuery.data.length > 0 && (
          <CreditsList credits={creditsQuery.data} onNavigate={onNavigate} />
        )}
      </section>
    </div>
  );
}
