import { createLogger } from '../logger';
import type {
  AiState,
  AppSettingsState,
  ManualEpgSource,
  SetupCategoryFilter,
  SetupCustomTheme,
  SetupState,
} from '../shared/setup';
import { categoryFilterValue, parseAppSettingsPatch, parseThemesList } from './actions';
import {
  booleanValue,
  httpUrl,
  objectValue,
  stringValue,
  subtitleLanguage,
} from './validation';

const log = createLogger('setup');

export type { AiState, ManualEpgSource, OnlineSubtitleState, SetupState } from '../shared/setup';

function defaultAiState(): AiState {
  return { baseUrl: '', model: '', apiKeyConfigured: false, extraHeadersConfigured: false };
}

function defaultAppSettings(): AppSettingsState {
  return {
    locale: 'system', theme: '', themes: [], customThemes: [],
    overlayStyle: '', textSize: '', animationMode: '', guideLayout: '', tzMode: '',
    epgOffsets: {}, autoPlay: false, livePreview: false, channelCycleMode: '',
    videoQuality: '', headerPlayback: '', liveReconnectAttempts: 0,
    numberEntryOsdTimeoutMs: 0, playerOsdTimeoutMs: 0,
    playlistRefreshHours: 0, epgRefreshHours: 0, xtreamCatalogRefreshHours: 0,
    aiEnabled: false, aiSearchExpansion: false, aiProgramGenres: false,
    aiDailyRequestCap: 0, aiDailyTokenCap: 0, aiContextTokens: 0,
  };
}

// Like the AI state, a bad field drops to no filter instead of rejecting the
// whole snapshot, which would stall every phone action.
function categoryFilterState(value: unknown, field: string): SetupCategoryFilter | undefined {
  if (value === undefined) return undefined;
  try {
    return categoryFilterValue(value, field);
  } catch (e) {
    log.warn('Invalid category filter; dropping it', 'event=setup.category_filter.invalid',
      'reason=' + (e instanceof Error ? e.message.replace(/\s+/g, '_') : 'unknown'));
    return undefined;
  }
}

function appSettingsState(value: unknown): AppSettingsState {
  if (value === undefined) return defaultAppSettings();
  try {
    const input = objectValue(value);
    return {
      ...defaultAppSettings(),
      ...parseAppSettingsPatch(input),
      themes: parseThemesList(input.themes),
    };
  } catch (e) {
    log.warn('Invalid app settings state; publishing defaults', 'event=setup.app_settings.invalid',
      'reason=' + (e instanceof Error ? e.message.replace(/\s+/g, '_') : 'unknown'));
    return defaultAppSettings();
  }
}

function cloneCategoryFilter(filter: SetupCategoryFilter | undefined): SetupCategoryFilter | undefined {
  return filter ? { mode: filter.mode, ids: filter.ids.slice() } : undefined;
}

function cloneCustomThemes(themes: SetupCustomTheme[]): SetupCustomTheme[] {
  return themes.map(theme => ({ ...theme, seeds: { ...theme.seeds } }));
}

function cloneAppSettings(settings: AppSettingsState): AppSettingsState {
  return {
    ...settings,
    themes: settings.themes.map(theme => ({ ...theme })),
    customThemes: cloneCustomThemes(settings.customThemes),
    epgOffsets: { ...settings.epgOffsets },
  };
}

// A missing or invalid AI state falls back to the default: a bad AI field
// must not reject the whole snapshot, which would stall every phone action.
function aiState(value: unknown): AiState {
  if (value === undefined) return defaultAiState();
  try {
    return parseAiState(value);
  } catch (e) {
    log.warn('Invalid AI state; publishing defaults', 'event=setup.ai_state.invalid',
      'reason=' + (e instanceof Error ? e.message.replace(/\s+/g, '_') : 'unknown'));
    return defaultAiState();
  }
}

function parseAiState(value: unknown): AiState {
  const input = objectValue(value);
  const baseUrl = typeof input.baseUrl === 'string' && input.baseUrl.trim() === ''
    ? ''
    : httpUrl(input.baseUrl, 'AI server URL');
  return {
    baseUrl,
    model: stringValue(input.model, 'AI model', 200, false),
    apiKeyConfigured: booleanValue(input.apiKeyConfigured, 'AI API key status'),
    extraHeadersConfigured: booleanValue(input.extraHeadersConfigured, 'AI HTTP headers status'),
  };
}

function enabledState(value: unknown): { enabled?: false } {
  if (value === undefined) return {};
  return booleanValue(value, 'source enabled state') ? {} : { enabled: false };
}

function manualEpgSources(value: unknown): ManualEpgSource[] {
  if (!Array.isArray(value) || value.length > 100) {
    throw new Error('Invalid program guide sources');
  }
  const seen: Record<string, boolean> = {};
  return value.map(source => {
    const item = objectValue(source);
    if (!Array.isArray(item.playlistIds) || item.playlistIds.length > 100) {
      throw new Error('Invalid program guide playlist scope');
    }
    const url = httpUrl(item.url, 'program guide URL');
    const playlistIds = item.playlistIds.map(id =>
      stringValue(id, 'playlist id', 120));
    if (seen[url]) throw new Error('Duplicate program guide source URL');
    seen[url] = true;
    return { url, playlistIds };
  });
}

export function parseSetupState(value: unknown): SetupState {
  const input = objectValue(value);
  if (!Array.isArray(input.playlists) || input.playlists.length > 100 ||
      !Array.isArray(input.xtreamAccounts) || input.xtreamAccounts.length > 100) {
    throw new Error('Invalid setup state');
  }
  const playlists = input.playlists.map(value => {
    const item = objectValue(value);
    return {
      id: stringValue(item.id, 'playlist id', 120),
      name: stringValue(item.name, 'playlist name', 120),
      url: httpUrl(item.url, 'playlist URL'),
      ...enabledState(item.enabled),
    };
  });
  const xtreamAccounts = input.xtreamAccounts.map(value => {
    const item = objectValue(value);
    const liveCategories = categoryFilterState(item.liveCategories, 'live categories');
    const vodCategories = categoryFilterState(item.vodCategories, 'movie categories');
    const seriesCategories = categoryFilterState(item.seriesCategories, 'series categories');
    return {
      id: stringValue(item.id, 'Xtream id', 120),
      name: stringValue(item.name, 'Xtream name', 120),
      serverUrl: httpUrl(item.serverUrl, 'server URL'),
      username: stringValue(item.username, 'username', 256),
      ...enabledState(item.enabled),
      ...(liveCategories ? { liveCategories } : {}),
      ...(vodCategories ? { vodCategories } : {}),
      ...(seriesCategories ? { seriesCategories } : {}),
    };
  });
  if (input.uploadedPlaylists !== undefined &&
      (!Array.isArray(input.uploadedPlaylists) || input.uploadedPlaylists.length > 100)) {
    throw new Error('Invalid uploaded playlists');
  }
  const uploadedPlaylists = (input.uploadedPlaylists ?? []).map(value => {
    const item = objectValue(value);
    return {
      id: stringValue(item.id, 'uploaded playlist id', 120),
      uploadId: stringValue(item.uploadId, 'upload id', 60),
      ...enabledState(item.enabled),
    };
  });
  const parsedManualEpgSources = manualEpgSources(input.manualEpgSources);
  const onlineSubtitles = objectValue(input.onlineSubtitles);
  return {
    playlists,
    xtreamAccounts,
    uploadedPlaylists,
    manualEpgSources: parsedManualEpgSources,
    onlineSubtitles: {
      preferredLanguage: subtitleLanguage(onlineSubtitles.preferredLanguage),
      subdlConfigured: booleanValue(onlineSubtitles.subdlConfigured, 'SubDL status'),
      assrtConfigured: booleanValue(onlineSubtitles.assrtConfigured, 'Assrt status'),
      opensubtitlesConfigured: booleanValue(
        onlineSubtitles.opensubtitlesConfigured,
        'OpenSubtitles status',
      ),
      opensubtitlesApiKeyConfigured: booleanValue(
        onlineSubtitles.opensubtitlesApiKeyConfigured,
        'OpenSubtitles API key status',
      ),
      opensubtitlesPasswordConfigured: booleanValue(
        onlineSubtitles.opensubtitlesPasswordConfigured,
        'OpenSubtitles password status',
      ),
      opensubtitlesUsername: stringValue(
        onlineSubtitles.opensubtitlesUsername,
        'OpenSubtitles username',
        256,
        false,
      ),
    },
    ai: aiState(input.ai),
    settings: appSettingsState(input.settings),
  };
}

export class SetupStateStore {
  private state: SetupState = {
    playlists: [],
    xtreamAccounts: [],
    uploadedPlaylists: [],
    manualEpgSources: [],
    onlineSubtitles: {
      preferredLanguage: '',
      subdlConfigured: false,
      assrtConfigured: false,
      opensubtitlesConfigured: false,
      opensubtitlesApiKeyConfigured: false,
      opensubtitlesPasswordConfigured: false,
      opensubtitlesUsername: '',
    },
    ai: defaultAiState(),
    settings: defaultAppSettings(),
  };

  set(state: SetupState): void {
    this.state = {
      playlists: state.playlists.map(item => ({ ...item })),
      xtreamAccounts: state.xtreamAccounts.map(item => ({
        ...item,
        liveCategories: cloneCategoryFilter(item.liveCategories),
        vodCategories: cloneCategoryFilter(item.vodCategories),
        seriesCategories: cloneCategoryFilter(item.seriesCategories),
      })),
      uploadedPlaylists: state.uploadedPlaylists.map(item => ({ ...item })),
      manualEpgSources: state.manualEpgSources.map(item => ({
        url: item.url,
        playlistIds: item.playlistIds.slice(),
      })),
      onlineSubtitles: { ...state.onlineSubtitles },
      ai: { ...state.ai },
      settings: cloneAppSettings(state.settings ?? defaultAppSettings()),
    };
  }

  get(): SetupState {
    return {
      playlists: this.state.playlists.map(item => ({ ...item })),
      xtreamAccounts: this.state.xtreamAccounts.map(item => ({
        ...item,
        liveCategories: cloneCategoryFilter(item.liveCategories),
        vodCategories: cloneCategoryFilter(item.vodCategories),
        seriesCategories: cloneCategoryFilter(item.seriesCategories),
      })),
      uploadedPlaylists: this.state.uploadedPlaylists.map(item => ({ ...item })),
      manualEpgSources: this.state.manualEpgSources.map(item => ({
        url: item.url,
        playlistIds: item.playlistIds.slice(),
      })),
      onlineSubtitles: { ...this.state.onlineSubtitles },
      ai: { ...this.state.ai },
      settings: cloneAppSettings(this.state.settings ?? defaultAppSettings()),
    };
  }
}
