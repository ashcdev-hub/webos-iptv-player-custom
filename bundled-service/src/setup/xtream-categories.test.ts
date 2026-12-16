import { describe, expect, it, vi } from 'vitest';

const { fetchManifestMock } = vi.hoisted(() => ({ fetchManifestMock: vi.fn() }));
vi.mock('../fetch/manifest-fetch', () => ({ fetchManifest: fetchManifestMock }));

import { parseSetupAction } from './actions';
import {
  fetchXtreamCategories,
  parseXtreamCategoriesRequest,
} from './xtream-categories';

describe('setup action category filters', () => {
  it('parses filters on an xtream action, omitting absent ones', () => {
    const parsed = parseSetupAction({
      type: 'xtream',
      serverUrl: 'http://host:8080',
      username: 'u',
      password: 'p',
      vodCategories: { mode: 'exclude', ids: ['2', '2', ' 3 '] },
    });
    expect(parsed).toEqual({
      type: 'xtream',
      serverUrl: 'http://host:8080',
      username: 'u',
      password: 'p',
      vodCategories: { mode: 'exclude', ids: ['2', '3'] },
    });
  });

  it('rejects an invalid category filter mode', () => {
    expect(() => parseSetupAction({
      type: 'xtream',
      serverUrl: 'http://host:8080',
      username: 'u',
      password: 'p',
      seriesCategories: { mode: 'other', ids: ['1'] },
    })).toThrow('Invalid series categories');
  });

  it('parses set-xtream-categories with null meaning clear', () => {
    expect(parseSetupAction({
      type: 'set-xtream-categories',
      accountId: 'a1',
      vodCategories: null,
      seriesCategories: { mode: 'include', ids: ['7'] },
    })).toEqual({
      type: 'set-xtream-categories',
      accountId: 'a1',
      vodCategories: null,
      seriesCategories: { mode: 'include', ids: ['7'] },
    });
  });

  it('validates an app-settings patch and drops unknown fields', () => {
    const parsed = parseSetupAction({
      type: 'app-settings',
      patch: {
        theme: 'black-white',
        autoPlay: true,
        epgRefreshHours: 12,
        notASetting: 'x',
        customThemes: [{
          id: 'custom-a',
          name: 'Mine',
          base: 'midnight',
          seeds: {
            mode: 'dark', accent: '#112233', background: '#000000', elevation: 1,
            highContrast: false, focus: 'accent', glow: 1, radius: 8,
            font: 'default', weight: 'regular', overlayOpacity: 90,
            overlayBlur: true, past: '#111111', live: '#222222', future: '#333333',
          },
        }],
        epgOffsets: { 'http://host/epg.xml': -30 },
      },
    });
    expect(parsed.type).toBe('app-settings');
    if (parsed.type === 'app-settings') {
      expect(parsed.patch.theme).toBe('black-white');
      expect(parsed.patch.autoPlay).toBe(true);
      expect(parsed.patch.epgRefreshHours).toBe(12);
      expect(parsed.patch.customThemes).toHaveLength(1);
      expect(parsed.patch.epgOffsets).toEqual({ 'http://host/epg.xml': -30 });
      expect(parsed.patch).not.toHaveProperty('notASetting');
    }
  });

  it('rejects an out-of-range app-settings number', () => {
    expect(() => parseSetupAction({
      type: 'app-settings',
      patch: { liveReconnectAttempts: 99 },
    })).toThrow('Invalid liveReconnectAttempts');
  });
});

describe('fetchXtreamCategories', () => {
  it('parses a request and rejects an empty password', () => {
    expect(parseXtreamCategoriesRequest({
      serverUrl: 'http://host:8080/',
      username: 'u',
      password: 'p',
    })).toEqual({ serverUrl: 'http://host:8080/', username: 'u', password: 'p' });
    expect(() => parseXtreamCategoriesRequest({
      serverUrl: 'http://host:8080',
      username: 'u',
      password: '',
    })).toThrow('Invalid password');
  });

  it('fetches and maps all three category lists', async () => {
    fetchManifestMock.mockImplementation((input: { url: string }, done: (r: unknown) => void) => {
      const action = /action=([^&]+)/.exec(input.url)?.[1];
      const bodies: Record<string, string> = {
        get_live_categories: '[{"category_id":"1","category_name":"Alpha"}]',
        get_vod_categories: '[{"category_id":2,"category_name":"Movies"}]',
        get_series_categories: '[]',
      };
      done({ returnValue: true, status: 200, url: input.url, text: bodies[action || ''] || '' });
    });
    const result = await new Promise<{ status: number; body: unknown }>((resolve) => {
      fetchXtreamCategories(
        { serverUrl: 'http://host:8080/some/path', username: 'u s', password: 'p' },
        (status, body) => resolve({ status, body }),
      );
    });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      live: [{ id: '1', name: 'Alpha' }],
      vod: [{ id: '2', name: 'Movies' }],
      series: [],
    });
    const firstUrl = fetchManifestMock.mock.calls[0][0].url as string;
    expect(firstUrl).toContain('http://host:8080/player_api.php?');
    expect(firstUrl).toContain('username=u%20s');
  });

  it('reports unavailable when the provider fetch fails', async () => {
    fetchManifestMock.mockImplementation((_input: unknown, done: (r: unknown) => void) => {
      done({ returnValue: false, errorCode: 'http_404', errorText: 'missing' });
    });
    const result = await new Promise<{ status: number; body: unknown }>((resolve) => {
      fetchXtreamCategories(
        { serverUrl: 'http://host:8080', username: 'u', password: 'p' },
        (status, body) => resolve({ status, body }),
      );
    });
    expect(result).toEqual({ status: 502, body: { error: 'categories_unavailable' } });
  });
});
