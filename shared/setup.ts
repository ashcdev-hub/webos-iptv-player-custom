// The setup state and actions as they travel between the TV, the bundled
// service, and the phone page. Types only.

// What GET /info tells the TV app about the service.
export interface ServiceInfo {
  ip: string;
  port: number;
  setupUrl: string;
  manualUrl: string;
  pairingCode: string;
  // Absolute upload storage path on the device, for debugging.
  dataDir?: string;
}

export interface OnlineSubtitleState {
  preferredLanguage: string;
  subdlConfigured: boolean;
  assrtConfigured: boolean;
  opensubtitlesConfigured: boolean;
  opensubtitlesApiKeyConfigured: boolean;
  opensubtitlesPasswordConfigured: boolean;
  opensubtitlesUsername: string;
}

export interface AiState {
  baseUrl: string;
  model: string;
  apiKeyConfigured: boolean;
  extraHeadersConfigured: boolean;
}

export interface ManualEpgSource {
  url: string;
  // Empty means the source applies to every playlist.
  playlistIds: string[];
}

export interface SetupCategoryFilter {
  mode: 'include' | 'exclude';
  ids: string[];
}

export interface SetupCategory {
  id: string;
  name: string;
}

export interface SetupCustomThemeSeeds {
  mode: string;
  accent: string;
  background: string;
  elevation: number;
  highContrast: boolean;
  focus: string;
  glow: number;
  radius: number;
  font: string;
  weight: string;
  overlayOpacity: number;
  overlayBlur: boolean;
  past: string;
  live: string;
  future: string;
}

export interface SetupCustomTheme {
  id: string;
  name: string;
  base: string;
  seeds: SetupCustomThemeSeeds;
}

// The scalar app settings snapshot the TV publishes and the phone page can
// patch. Enum-valued fields travel as plain strings; the TV validates them
// against its own registries when applying a patch.
export interface AppSettingsState {
  locale: string;
  theme: string;
  themes: Array<{ id: string; name: string }>;
  customThemes: SetupCustomTheme[];
  overlayStyle: string;
  textSize: string;
  animationMode: string;
  guideLayout: string;
  tzMode: string;
  epgOffsets: Record<string, number>;
  autoPlay: boolean;
  livePreview: boolean;
  channelCycleMode: string;
  videoQuality: string;
  headerPlayback: string;
  liveReconnectAttempts: number;
  numberEntryOsdTimeoutMs: number;
  playerOsdTimeoutMs: number;
  playlistRefreshHours: number;
  epgRefreshHours: number;
  xtreamCatalogRefreshHours: number;
  aiEnabled: boolean;
  aiSearchExpansion: boolean;
  aiProgramGenres: boolean;
  aiDailyRequestCap: number;
  aiDailyTokenCap: number;
  aiContextTokens: number;
}

export interface SetupState {
  playlists: Array<{ id: string; name: string; url: string; enabled?: boolean }>;
  xtreamAccounts: Array<{
    id: string;
    name: string;
    serverUrl: string;
    username: string;
    enabled?: boolean;
    liveCategories?: SetupCategoryFilter;
    vodCategories?: SetupCategoryFilter;
    seriesCategories?: SetupCategoryFilter;
  }>;
  uploadedPlaylists: Array<{
    id: string;
    uploadId: string;
    enabled?: boolean;
  }>;
  manualEpgSources: ManualEpgSource[];
  onlineSubtitles: OnlineSubtitleState;
  ai: AiState;
  settings?: AppSettingsState;
}

export interface OpenSubtitlesCredentials {
  apiKey?: string;
  username?: string;
  password?: string;
}

export type SetupActionPayload =
  | { type: 'playlist'; name: string; url: string }
  | {
      type: 'xtream'; serverUrl: string; username: string; password: string;
      liveCategories?: SetupCategoryFilter;
      vodCategories?: SetupCategoryFilter;
      seriesCategories?: SetupCategoryFilter;
    }
  | {
      // Present fields replace that kind's filter; null clears it; omitted
      // fields keep the account's current filter.
      type: 'set-xtream-categories'; accountId: string;
      liveCategories?: SetupCategoryFilter | null;
      vodCategories?: SetupCategoryFilter | null;
      seriesCategories?: SetupCategoryFilter | null;
    }
  | { type: 'app-settings'; patch: Partial<AppSettingsState> }
  | { type: 'manual-epg-sources'; sources: ManualEpgSource[] }
  | { type: 'remove-source'; sourceId: string }
  | { type: 'set-source-enabled'; sourceId: string; enabled: boolean }
  | {
      type: 'online-subtitles';
      preferredLanguage: string;
      subdlApiKey?: string;
      assrtApiKey?: string;
      opensubtitles?: OpenSubtitlesCredentials | null;
    }
  | {
      type: 'ai';
      baseUrl: string;
      model: string;
      // Omitted keeps the TV's value; an empty string clears it.
      apiKey?: string;
      extraHeaders?: string;
    };

export type SetupAction = SetupActionPayload & { id: number };
