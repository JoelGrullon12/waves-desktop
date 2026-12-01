import type { CachedSearchResult } from "@/types/track";
import type {
  AppDataInfo,
  AppDataMoveResult,
  AppUpdateStatus,
  EnginePlayResult,
  EngineSnapshot,
  PlayedTrack,
  MetadataCacheStatus,
  RemoteCommand,
  RemoteControlInfo,
  RemoteState,
  TrackCollectionMembership,
  SyncConfigInfo,
  SyncConfigResult,
  SyncStatus,
} from "@/types/player";
import type {
  FavoriteTracksPage,
  LikedTrackIdsPage,
  Track,
  TrackCredit,
  TrackLyrics,
  TrackPage,
} from "@/types/track";
import type {
  AlbumDetail,
  AlbumPage,
  AlbumSummary,
  ArtistCard,
  ArtistPage,
  SearchResults,
  MixRelationName,
  MixSummary,
  PlaylistCoverChoice,
  PlaylistDetail,
  PlaylistEditResult,
  PlaylistSummary,
} from "@/types/media";

interface TidalAppCredentialsStatus {
  configured: boolean;
  source: "env" | "stored" | "project";
  clientId: string;
}

declare global {
  interface Window {
    api: {
      // Which TIDAL developer app signs in: Waves' own ("project"), the
      // user's own saved in Settings ("stored") or .env ("env").
      getCredentialsStatus: () => Promise<TidalAppCredentialsStatus>;
      // The secret is optional: an app used as a public client has none.
      saveCredentials: (
        clientId: string,
        clientSecret: string | null,
      ) => Promise<{ success: boolean; error?: string }>;
      // Back to Waves' own app (.env ones stay in use).
      clearCredentials: () => Promise<TidalAppCredentialsStatus>;
      // Folder with settings.ini, the database and the secrets. Changing it
      // opens a folder picker and restarts the app.
      getAppDataInfo: () => Promise<AppDataInfo>;
      openAppDataFolder: () => Promise<{ success: boolean; error?: string }>;
      changeAppDataLocation: () => Promise<AppDataMoveResult | null>;
      useDefaultAppDataLocation: () => Promise<AppDataMoveResult>;
      login: () => Promise<{ isAuthenticated: boolean; userId: string | null }>;
      logout: () => Promise<{ isAuthenticated: boolean }>;
      isAuthenticated: () => Promise<boolean>;
      // TIDAL stopped accepting one of the sessions; the app is signed out.
      onSessionEnded: (listener: () => void) => () => void;
      searchTracks: (query: string) => Promise<Track[]>;
      getAlbumTracksPage: (albumId: string, cursor: string | null) => Promise<TrackPage>;
      getPlaylistTracksPage: (
        playlistId: string,
        cursor: string | null,
      ) => Promise<TrackPage>;
      getFavoriteTracksPage: (cursor: string | null) => Promise<FavoriteTracksPage>;
      getLikedTrackIdsPage: (cursor: string | null) => Promise<LikedTrackIdsPage>;
      getTracksByIds: (trackIds: string[]) => Promise<Track[]>;
      getUserPlaylists: () => Promise<PlaylistSummary[]>;
      getRecentAlbums: () => Promise<AlbumSummary[]>;
      getMixes: (relationship: MixRelationName) => Promise<MixSummary[]>;
      getMixTracksPage: (
        mixType: string,
        mixId: string,
        cursor: string | null,
      ) => Promise<TrackPage>;
      getAlbumDetail: (albumId: string) => Promise<AlbumDetail>;
      getPlaylistDetail: (playlistId: string) => Promise<PlaylistDetail>;
      getMixDetail: (mixType: string, mixId: string) => Promise<MixSummary>;
      // forceRefresh skips the copy kept on disk (the Refresh button).
      getReleasesFeed: (forceRefresh?: boolean) => Promise<AlbumSummary[]>;
      getArtistDetail: (artistId: string) => Promise<ArtistCard>;
      getArtistTracksPage: (artistId: string, cursor: string | null) => Promise<TrackPage>;
      getArtistAlbumsPage: (artistId: string, cursor: string | null) => Promise<AlbumPage>;
      getCollectionAlbumsPage: (cursor: string | null) => Promise<AlbumPage>;
      getCollectionArtistsPage: (cursor: string | null) => Promise<ArtistPage>;
      // Albums, artists and playlists; tracks come from `searchTracks`.
      searchCollections: (query: string) => Promise<SearchResults>;
      // Writes to the user's TIDAL library.
      addTracksToLikes: (trackIds: string[]) => Promise<void>;
      removeTracksFromLikes: (trackIds: string[]) => Promise<void>;
      addTracksToPlaylist: (playlistId: string, trackIds: string[]) => Promise<void>;
      // A track given without its row id loses every row it has in the playlist.
      // Resolves to the number of rows removed.
      removeTracksFromPlaylist: (
        playlistId: string,
        items: Array<{ trackId: string; itemId: string | null }>,
      ) => Promise<number>;
      createPlaylist: (name: string) => Promise<PlaylistSummary>;
      deletePlaylist: (playlistId: string) => Promise<void>;
      // Editing a playlist the user owns. Uploading opens a file picker in the
      // main process and returns null when the user cancels it.
      updatePlaylist: (playlistId: string, name: string, description: string) => Promise<PlaylistEditResult>;
      getSuggestedPlaylistCovers: (playlistId: string) => Promise<PlaylistCoverChoice[]>;
      setPlaylistCover: (playlistId: string, artworkId: string) => Promise<PlaylistEditResult>;
      uploadPlaylistCover: (playlistId: string) => Promise<PlaylistEditResult | null>;
      // Lyrics and credits (they need full playback connected; see trackDetails.ts).
      getTrackLyrics: (trackId: string) => Promise<TrackLyrics | null>;
      getTrackCredits: (trackId: string) => Promise<TrackCredit[]>;
      // Local settings (settings.ini) and the saved play queue (SQLite).
      getPreferences: () => Promise<Record<string, string>>;
      setPreference: (key: string, value: string) => Promise<void>;
      saveQueue: (trackIds: string[]) => Promise<void>;
      loadQueue: () => Promise<string[]>;
      // Local listening statistics (SQLite).
      incrementPlayCount: (trackId: string) => Promise<number>;
      // The same ids ordered for smart shuffle: least played first, random within ties.
      getSmartShuffleOrder: (trackIds: string[]) => Promise<string[]>;
      getPlayCounts: (trackIds: string[]) => Promise<Record<string, number>>;
      // `withinDays` null means all time.
      getTopPlayed: (limit: number, withinDays: number | null) => Promise<PlayedTrack[]>;
      // Cloud copy of the play counts (Turso).
      getSyncStatus: () => Promise<SyncStatus>;
      runSyncNow: () => Promise<SyncStatus>;
      getSyncConfig: () => Promise<SyncConfigInfo>;
      // Checks the database answers before saving.
      saveSyncConfig: (databaseUrl: string, authToken: string) => Promise<SyncConfigResult>;
      clearSyncConfig: () => Promise<SyncConfigResult>;
      // Opens Google's sign-in in the browser; the account's Drive becomes the
      // sync (and replaces a Turso database).
      connectGoogleSync: () => Promise<SyncConfigResult>;
      // deleteCloudCopy also removes Waves' files from the account's Drive.
      disconnectGoogleSync: (deleteCloudCopy: boolean) => Promise<SyncConfigResult>;
      // Phone remote served on the local network.
      getRemoteControlInfo: () => Promise<RemoteControlInfo>;
      setRemoteControlEnabled: (enabled: boolean) => Promise<RemoteControlInfo>;
      regenerateRemoteControlToken: () => Promise<RemoteControlInfo>;
      setRemoteControlPort: (port: number) => Promise<RemoteControlInfo>;
      publishRemoteState: (state: RemoteState) => Promise<void>;
      onRemoteCommand: (listener: (command: RemoteCommand) => void) => () => void;
      // Local copy of the library (liked songs and playlists), off by default.
      getCacheStatus: () => Promise<MetadataCacheStatus>;
      setCacheEnabled: (isEnabled: boolean) => Promise<MetadataCacheStatus>;
      refreshCache: () => Promise<MetadataCacheStatus>;
      searchCache: (query: string) => Promise<CachedSearchResult[]>;
      getCacheMemberships: (trackIds: string[]) => Promise<Record<string, TrackCollectionMembership>>;
      onCacheStatus: (listener: (status: MetadataCacheStatus) => void) => () => void;
      // Automatic updates from GitHub Releases (packaged nsis / AppImage only).
      getUpdateStatus: () => Promise<AppUpdateStatus>;
      checkForUpdates: () => Promise<AppUpdateStatus>;
      downloadUpdate: () => Promise<AppUpdateStatus>;
      // Quits and installs the downloaded update; the new version starts by itself.
      installUpdate: () => Promise<void>;
      setUpdatePrerelease: (allowPrerelease: boolean) => Promise<AppUpdateStatus>;
      onUpdateStatus: (listener: (status: AppUpdateStatus) => void) => () => void;
      // Playback engine (TIDAL's web player in a hidden window).
      playerPlay: (trackId: string) => Promise<EnginePlayResult>;
      playerSetNext: (trackId: string | null) => Promise<boolean>;
      playerPause: () => Promise<boolean>;
      playerResume: () => Promise<boolean>;
      playerSeek: (seconds: number) => Promise<boolean>;
      playerSetVolume: (level: number) => Promise<boolean>;
      playerStop: () => Promise<boolean>;
      onPlayerState: (listener: (snapshot: EngineSnapshot) => void) => () => void;
      // Next / previous media keys, which the page of the engine receives.
      onPlayerMediaKey: (listener: (command: "next" | "previous") => void) => () => void;
      // The window has no system frame; the page's title bar drives it.
      windowMinimize: () => Promise<void>;
      windowToggleMaximize: () => Promise<void>;
      windowClose: () => Promise<void>;
      windowIsMaximized: () => Promise<boolean>;
      onWindowMaximizedChange: (listener: (isMaximized: boolean) => void) => () => void;
      // Menu of the tray icon (shown while "close to tray" is on).
      onTrayCommand: (listener: (command: "toggle-play" | "next") => void) => () => void;
      webLogin: () => Promise<{ success: boolean; error?: string }>;
      webLogout: () => Promise<{ success: boolean }>;
      isWebSessionConnected: () => Promise<boolean>;
    };
  }
}

export {};