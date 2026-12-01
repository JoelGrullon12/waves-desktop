import type { ArtistSummary } from "./track";

export type MediaType = "playlist" | "album" | "mix";

// The shared visual for Home cards and the generic detail view. `mixType` is
// only present for mixes: it is the TIDAL resource type (e.g. `userDailyMixes`)
// that the mix items endpoint is keyed by.
export interface MediaSummary {
  id: string;
  type: MediaType;
  mixType?: string;
  title: string;
  subtitle?: string;
  cover?: string | null;
  numberOfItems?: number;
  releaseDate?: string;
  isExplicit?: boolean;
}

export interface PlaylistSummary {
  id: string;
  title: string;
  cover?: string | null;
  numberOfItems: number;
  duration: number;
  playlistType?: string | null;
  // ISO date of the last change to the playlist, when TIDAL reports it.
  lastModifiedAt?: string | null;
}

export interface AlbumSummary {
  id: string;
  title: string;
  cover?: string | null;
  artists: ArtistSummary[];
  releaseDate?: string | null;
  numberOfItems: number;
  isExplicit?: boolean;
}

export interface MixSummary {
  id: string;
  mixType: string;
  title: string;
  cover?: string | null;
  numberOfItems: number;
}

export interface AlbumDetail {
  id: string;
  title: string;
  cover?: string | null;
  artists: ArtistSummary[];
  releaseDate?: string | null;
  numberOfItems: number;
  isExplicit?: boolean;
  duration: number;
}

export interface PlaylistDetail {
  id: string;
  title: string;
  cover?: string | null;
  playlistType?: string | null;
  // What the owner wrote about the playlist; null when empty.
  description?: string | null;
  numberOfItems: number;
  duration: number;
}

export type MixRelationName = "myMixes" | "discoveryMixes";

// An artist as shown on cards and at the top of the artist page.
export interface ArtistCard {
  id: string;
  name: string;
  picture?: string | null;
}

export interface AlbumPage {
  albums: AlbumSummary[];
  nextCursor: string | null;
}

export interface ArtistPage {
  artists: ArtistCard[];
  nextCursor: string | null;
}

// Search results other than tracks.
export interface SearchResults {
  albums: AlbumSummary[];
  artists: ArtistCard[];
  playlists: PlaylistSummary[];
}

// A cover TIDAL suggests for a playlist.
export interface PlaylistCoverChoice {
  artworkId: string;
  imageUrl: string;
}

export type PlaylistEditResult = { success: true } | { success: false; error: string };
