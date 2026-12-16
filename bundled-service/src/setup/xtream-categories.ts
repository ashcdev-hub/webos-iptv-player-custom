import * as nodeUrl from 'url';
import { fetchManifest } from '../fetch/manifest-fetch';
import type { SetupCategory } from '../shared/setup';
import { httpUrl, objectValue, stringValue } from './validation';

export interface XtreamCategoriesRequest {
  serverUrl: string;
  username: string;
  password: string;
}

export interface XtreamCategoriesResult {
  live: SetupCategory[];
  vod: SetupCategory[];
  series: SetupCategory[];
}

const ACTIONS: Array<[keyof XtreamCategoriesResult, string]> = [
  ['live', 'get_live_categories'],
  ['vod', 'get_vod_categories'],
  ['series', 'get_series_categories'],
];

const MAX_CATEGORIES = 5000;
const MAX_NAME_LENGTH = 200;

export function parseXtreamCategoriesRequest(value: unknown): XtreamCategoriesRequest {
  const input = objectValue(value);
  const password = input.password;
  if (typeof password !== 'string' || !password || password.length > 256) {
    throw new Error('Invalid password');
  }
  return {
    serverUrl: httpUrl(input.serverUrl, 'server URL'),
    username: stringValue(input.username, 'username', 256),
    password,
  };
}

function playerApiUrl(serverUrl: string, username: string, password: string, action: string): string | null {
  const parsed = nodeUrl.parse(serverUrl);
  if (!parsed.hostname || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) return null;
  const port = parsed.port ? ':' + parsed.port : '';
  return parsed.protocol + '//' + parsed.hostname + port + '/player_api.php?username=' +
    encodeURIComponent(username) + '&password=' + encodeURIComponent(password) +
    '&action=' + encodeURIComponent(action);
}

function parseCategories(text: string): SetupCategory[] | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;
  const categories: SetupCategory[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const rawId = item.category_id !== undefined ? item.category_id : item.id;
    const rawName = item.category_name !== undefined ? item.category_name : item.name;
    const id = rawId === undefined || rawId === null ? '' : String(rawId).trim();
    const name = (rawName === undefined || rawName === null ? '' : String(rawName).trim())
      .slice(0, MAX_NAME_LENGTH);
    if (!id || id.length > 120) continue;
    categories.push({ id, name });
    if (categories.length >= MAX_CATEGORIES) break;
  }
  return categories;
}

// The categories the phone page ticks against: fetched here, on the TV side
// of the LAN, because a phone browser cannot reach most panels directly.
export function fetchXtreamCategories(
  input: XtreamCategoriesRequest,
  done: (status: number, body: unknown) => void,
): void {
  const result: XtreamCategoriesResult = { live: [], vod: [], series: [] };
  let index = 0;
  const next = (): void => {
    if (index >= ACTIONS.length) {
      done(200, result);
      return;
    }
    const [key, action] = ACTIONS[index++];
    const url = playerApiUrl(input.serverUrl, input.username, input.password, action);
    if (!url) {
      done(502, { error: 'categories_unavailable' });
      return;
    }
    fetchManifest({ url, maxBytes: 1024 * 1024, timeoutMs: 10000 }, (fetchResult) => {
      if (!fetchResult.returnValue) {
        done(502, { error: 'categories_unavailable' });
        return;
      }
      const categories = parseCategories(fetchResult.text);
      if (!categories) {
        done(502, { error: 'categories_unavailable' });
        return;
      }
      result[key] = categories;
      next();
    });
  };
  next();
}
