import type {
  AppSettingsState,
  ManualEpgSource,
  OpenSubtitlesCredentials,
  SetupAction,
  SetupActionPayload,
  SetupCategoryFilter,
  SetupCustomTheme,
} from '../shared/setup';
import {
  booleanValue,
  completeHttpUrl,
  httpUrl,
  objectValue,
  stringValue,
  subtitleLanguage,
} from './validation';

export type { SetupAction, SetupActionPayload } from '../shared/setup';

function passwordValue(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) {
    throw new Error('Invalid password');
  }
  return value;
}

function optionalApiKey(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 256) throw new Error(`Invalid ${field}`);
  return value.trim();
}

function optionalSecret(value: unknown, field: string, maxLength: number): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > maxLength) throw new Error(`Invalid ${field}`);
  return value.trim();
}

function parseManualEpgSources(value: unknown): ManualEpgSource[] {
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

export function categoryFilterValue(value: unknown, field: string): SetupCategoryFilter {
  const item = objectValue(value);
  if (item.mode !== 'include' && item.mode !== 'exclude') {
    throw new Error(`Invalid ${field}`);
  }
  if (!Array.isArray(item.ids) || item.ids.length > 5000) {
    throw new Error(`Invalid ${field}`);
  }
  const seen: Record<string, boolean> = {};
  const ids: string[] = [];
  for (const raw of item.ids) {
    const id = stringValue(raw, `${field} category id`, 120);
    if (!seen[id]) {
      seen[id] = true;
      ids.push(id);
    }
  }
  if (!ids.length) throw new Error(`Invalid ${field}`);
  return { mode: item.mode, ids };
}

function optionalCategoryFilter(
  input: Record<string, unknown>,
  key: string,
  field: string,
): SetupCategoryFilter | undefined {
  if (input[key] === undefined || input[key] === null) return undefined;
  return categoryFilterValue(input[key], field);
}

function intValue(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !isFinite(value) || Math.floor(value) !== value ||
      value < min || value > max) {
    throw new Error(`Invalid ${field}`);
  }
  return value;
}

function stringField(input: Record<string, unknown>, key: string, field: string, maxLength: number): string {
  return stringValue(input[key], field, maxLength);
}

export function parseThemesList(value: unknown): Array<{ id: string; name: string }> {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) throw new Error('Invalid themes');
  return value.map((entry) => {
    const item = objectValue(entry);
    return {
      id: stringValue(item.id, 'theme id', 64),
      name: stringValue(item.name, 'theme name', 120),
    };
  });
}

function parseCustomThemes(value: unknown): SetupCustomTheme[] {
  if (!Array.isArray(value) || value.length > 3) throw new Error('Invalid custom themes');
  return value.map((entry) => {
    const item = objectValue(entry);
    const seeds = objectValue(item.seeds);
    const radius = intValue(seeds.radius, 'theme radius', 0, 16);
    if ([0, 4, 8, 12, 16].indexOf(radius) < 0) throw new Error('Invalid theme radius');
    const overlayOpacity = intValue(seeds.overlayOpacity, 'theme overlay opacity', 0, 100);
    if ([60, 75, 90, 100].indexOf(overlayOpacity) < 0) throw new Error('Invalid theme overlay opacity');
    return {
      id: stringValue(item.id, 'custom theme id', 64),
      name: stringValue(item.name, 'custom theme name', 120),
      base: stringValue(item.base, 'custom theme base', 64),
      seeds: {
        mode: stringField(seeds, 'mode', 'theme mode', 32),
        accent: stringField(seeds, 'accent', 'theme accent', 32),
        background: stringField(seeds, 'background', 'theme background', 32),
        elevation: intValue(seeds.elevation, 'theme elevation', 0, 2),
        highContrast: booleanValue(seeds.highContrast, 'theme contrast'),
        focus: stringField(seeds, 'focus', 'theme focus', 32),
        glow: intValue(seeds.glow, 'theme glow', 0, 2),
        radius,
        font: stringField(seeds, 'font', 'theme font', 32),
        weight: stringField(seeds, 'weight', 'theme weight', 32),
        overlayOpacity,
        overlayBlur: booleanValue(seeds.overlayBlur, 'theme overlay blur'),
        past: stringField(seeds, 'past', 'theme past color', 32),
        live: stringField(seeds, 'live', 'theme live color', 32),
        future: stringField(seeds, 'future', 'theme future color', 32),
      },
    };
  });
}

function parseEpgOffsets(value: unknown): Record<string, number> {
  const item = objectValue(value);
  const keys = Object.keys(item);
  if (keys.length > 100) throw new Error('Invalid EPG time corrections');
  const offsets: Record<string, number> = {};
  for (const key of keys) {
    const url = stringValue(key, 'EPG source URL', 512);
    offsets[url] = intValue(item[key], 'EPG time correction', -720, 840);
  }
  return offsets;
}

// Validates the fields present in a patch; unknown fields are ignored and
// the read-only themes list is never taken from a patch.
export function parseAppSettingsPatch(value: unknown): Partial<AppSettingsState> {
  const input = objectValue(value);
  const patch: Partial<AppSettingsState> = {};
  const stringFields: Array<[string, number]> = [
    ['locale', 20], ['theme', 64], ['overlayStyle', 32], ['textSize', 32],
    ['animationMode', 32], ['guideLayout', 32], ['tzMode', 32],
    ['channelCycleMode', 32], ['videoQuality', 32], ['headerPlayback', 32],
  ];
  for (const [key, max] of stringFields) {
    if (input[key] !== undefined) {
      (patch as Record<string, unknown>)[key] = stringField(input, key, key, max);
    }
  }
  const booleanFields = [
    'autoPlay', 'livePreview', 'aiEnabled', 'aiSearchExpansion', 'aiProgramGenres',
  ];
  for (const key of booleanFields) {
    if (input[key] !== undefined) {
      (patch as Record<string, unknown>)[key] = booleanValue(input[key], key);
    }
  }
  const intFields: Array<[string, number, number]> = [
    ['liveReconnectAttempts', -1, 10],
    ['numberEntryOsdTimeoutMs', 0, 60000],
    ['playerOsdTimeoutMs', 0, 60000],
    ['playlistRefreshHours', 0, 48],
    ['epgRefreshHours', 0, 48],
    ['xtreamCatalogRefreshHours', 0, 48],
    ['aiDailyRequestCap', 0, 100000],
    ['aiDailyTokenCap', 0, 100000],
    ['aiContextTokens', 0, 1000000],
  ];
  for (const [key, min, max] of intFields) {
    if (input[key] !== undefined) {
      (patch as Record<string, unknown>)[key] = intValue(input[key], key, min, max);
    }
  }
  if (input.customThemes !== undefined) patch.customThemes = parseCustomThemes(input.customThemes);
  if (input.epgOffsets !== undefined) patch.epgOffsets = parseEpgOffsets(input.epgOffsets);
  return patch;
}

export function parseSetupAction(value: unknown): SetupActionPayload {
  const input = objectValue(value);
  if (input.type === 'playlist') {
    return {
      type: 'playlist',
      name: stringValue(input.name, 'playlist name', 120, false),
      url: httpUrl(input.url, 'playlist URL'),
    };
  }
  if (input.type === 'xtream') {
    const liveCategories = optionalCategoryFilter(input, 'liveCategories', 'live categories');
    const vodCategories = optionalCategoryFilter(input, 'vodCategories', 'movie categories');
    const seriesCategories = optionalCategoryFilter(input, 'seriesCategories', 'series categories');
    return {
      type: 'xtream',
      serverUrl: httpUrl(input.serverUrl, 'server URL'),
      username: stringValue(input.username, 'username', 256),
      password: passwordValue(input.password),
      ...(liveCategories ? { liveCategories } : {}),
      ...(vodCategories ? { vodCategories } : {}),
      ...(seriesCategories ? { seriesCategories } : {}),
    };
  }
  if (input.type === 'set-xtream-categories') {
    const pick = (key: string, field: string): SetupCategoryFilter | null | undefined => {
      if (input[key] === undefined) return undefined;
      if (input[key] === null) return null;
      return categoryFilterValue(input[key], field);
    };
    const liveCategories = pick('liveCategories', 'live categories');
    const vodCategories = pick('vodCategories', 'movie categories');
    const seriesCategories = pick('seriesCategories', 'series categories');
    return {
      type: 'set-xtream-categories',
      accountId: stringValue(input.accountId, 'account id', 120),
      ...(liveCategories !== undefined ? { liveCategories } : {}),
      ...(vodCategories !== undefined ? { vodCategories } : {}),
      ...(seriesCategories !== undefined ? { seriesCategories } : {}),
    };
  }
  if (input.type === 'app-settings') {
    return { type: 'app-settings', patch: parseAppSettingsPatch(input.patch) };
  }
  if (input.type === 'manual-epg-sources') {
    return {
      type: 'manual-epg-sources',
      sources: parseManualEpgSources(input.sources),
    };
  }
  if (input.type === 'remove-source') {
    return {
      type: 'remove-source',
      sourceId: stringValue(input.sourceId, 'source id', 120),
    };
  }
  if (input.type === 'set-source-enabled') {
    return {
      type: 'set-source-enabled',
      sourceId: stringValue(input.sourceId, 'source id', 120),
      enabled: booleanValue(input.enabled, 'source enabled state'),
    };
  }
  if (input.type === 'online-subtitles') {
    const subdlApiKey = optionalApiKey(input.subdlApiKey, 'SubDL API key');
    const assrtApiKey = optionalApiKey(input.assrtApiKey, 'Assrt token');
    let opensubtitles: OpenSubtitlesCredentials | null | undefined;
    if (input.opensubtitles === null) {
      opensubtitles = null;
    } else if (input.opensubtitles !== undefined) {
      const credentials = objectValue(input.opensubtitles);
      const apiKey = optionalApiKey(credentials.apiKey, 'OpenSubtitles API key');
      const username = optionalApiKey(credentials.username, 'OpenSubtitles username');
      const password = credentials.password === undefined
        ? undefined
        : credentials.password === ''
          ? ''
          : passwordValue(credentials.password);
      if (apiKey === undefined && username === undefined && password === undefined) {
        throw new Error('Invalid OpenSubtitles credentials');
      }
      opensubtitles = {
        ...(apiKey === undefined ? {} : { apiKey }),
        ...(username === undefined ? {} : { username }),
        ...(password === undefined ? {} : { password }),
      };
    }
    return {
      type: 'online-subtitles',
      preferredLanguage: subtitleLanguage(input.preferredLanguage),
      ...(subdlApiKey === undefined ? {} : { subdlApiKey }),
      ...(assrtApiKey === undefined ? {} : { assrtApiKey }),
      ...(opensubtitles === undefined ? {} : { opensubtitles }),
    };
  }
  if (input.type === 'ai') {
    const apiKey = optionalSecret(input.apiKey, 'AI API key', 1024);
    const extraHeaders = optionalSecret(input.extraHeaders, 'AI HTTP headers', 4096);
    const baseUrl = typeof input.baseUrl === 'string' && input.baseUrl.trim() === ''
      ? ''
      : httpUrl(completeHttpUrl(input.baseUrl), 'AI server URL');
    return {
      type: 'ai',
      baseUrl,
      model: stringValue(input.model, 'AI model', 200, false),
      ...(apiKey === undefined ? {} : { apiKey }),
      ...(extraHeaders === undefined ? {} : { extraHeaders }),
    };
  }
  throw new Error('Invalid setup action type');
}

export class SetupActionStore {
  private actions: SetupAction[] = [];
  private nextId = 1;

  add(payload: SetupActionPayload): SetupAction {
    if (this.actions.length >= 100) throw new Error('Too many pending setup actions');
    const action = { ...payload, id: this.nextId++ } as SetupAction;
    this.actions.push(action);
    return action;
  }

  list(): SetupAction[] {
    return this.actions.map(action => ({ ...action }));
  }

  remove(id: number): boolean {
    let index = -1;
    for (let i = 0; i < this.actions.length; i++) {
      if (this.actions[i].id === id) {
        index = i;
        break;
      }
    }
    if (index < 0) return false;
    this.actions.splice(index, 1);
    return true;
  }
}
