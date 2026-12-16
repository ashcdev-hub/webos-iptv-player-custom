// The Setup tab: pairing, sources, EPG, online subtitles, AI settings, and
// M3U uploads; also the language menu and the page's static strings.
import { uploadPath, type UploadListItem } from '../shared/upload';
import type {
  AiState, AppSettingsState, ManualEpgSource, OnlineSubtitleState, SetupActionPayload,
  SetupCategory, SetupCategoryFilter, SetupCustomTheme, SetupCustomThemeSeeds, SetupState,
} from '../shared/setup';
import { authenticatedUrl, onTokenRejected, onTokenReplaced, rejectSetupToken, setSetupToken, setupToken } from './auth';
import { isLocale, locale, LOCALE_CODES, localeName, setLocale, tr, trPlural, type Locale, type MessageKey } from './i18n';
import * as remote from './remote';
import { byId, clear, query } from './dom';
import { completeServerUrl, originOf } from '../shared/server-url';
import { ROUTES, setupActionPath } from '../shared/routes';
import { findSubtitleLanguage, searchSubtitleLanguages, SUBTITLE_PRESETS } from '../shared/subtitle-languages';

type UploadedSource = SetupState['uploadedPlaylists'][number];
type Field = HTMLInputElement | HTMLSelectElement;

const CREDENTIAL_MASK = '********';

function field(form: HTMLFormElement, name: string): Field {
  return form.elements.namedItem(name) as Field;
}

const drop = byId<HTMLLabelElement>('drop');
const fileEl = byId<HTMLInputElement>('file');
const list = byId<HTMLUListElement>('list');
const configuredList = byId('configured-list');
const pairCard = byId('pair-card');
const pairForm = byId<HTMLFormElement>('pair-form');
const pairCode = byId<HTMLInputElement>('pair-code');
const pairSlots = pairForm.querySelectorAll<HTMLElement>('.pair-slot');
const pairStatus = query('.pair-status', pairForm);
export const setupCard = byId('setup-card');
const languageTrigger = byId<HTMLButtonElement>('language-trigger');
const languageMenu = byId('language-menu');
const languageCurrent = byId('language-current');
const subtitleForm = query<HTMLFormElement>('[data-action="online-subtitles"]');
const subtitleState = byId('subtitle-state');
const preferredLanguage = query<HTMLSelectElement>('[name="preferredLanguage"]', subtitleForm);
const moreOption = query<HTMLOptionElement>('[value="more"]', preferredLanguage);
const languageEditor = byId('subtitle-language-editor');
const languageSearch = byId<HTMLInputElement>('subtitle-language-search');
const languageResults = byId('subtitle-language-results');
for (const language of SUBTITLE_PRESETS) {
  preferredLanguage.add(new Option(language.label, language.code), moreOption);
}

function showPreferredLanguage(value: string): void {
  const selected = findSubtitleLanguage(value);
  const saved = preferredLanguage.querySelector<HTMLOptionElement>('[data-saved-language]');
  if (saved && saved.value !== value) saved.remove();
  if (selected && !selected.preset && saved?.value !== value) {
    const option = new Option(selected.label, selected.code);
    option.dataset.savedLanguage = '';
    preferredLanguage.add(option, moreOption);
  }
  preferredLanguage.value = value;
  languageEditor.hidden = true;
}

function renderLanguageResults(): void {
  const choices = searchSubtitleLanguages(languageSearch.value);
  clear(languageResults);
  if (!choices.length) languageResults.textContent = tr('noResults');
  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.languageChoice = choice.code;
    button.textContent = choice.label;
    languageResults.appendChild(button);
  }
  languageResults.scrollTop = 0;
}

preferredLanguage.addEventListener('change', () => {
  languageEditor.hidden = preferredLanguage.value !== 'more';
  if (!languageEditor.hidden) {
    languageSearch.value = '';
    renderLanguageResults();
  }
});
languageSearch.addEventListener('input', renderLanguageResults);
languageSearch.addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  languageResults.querySelector('button')?.focus();
});
languageResults.addEventListener('click', event => {
  const code = (event.target as HTMLElement).dataset.languageChoice;
  if (!code) return;
  showPreferredLanguage(code);
  preferredLanguage.dataset.dirty = 'true';
  // Focusing a select during a tap can reopen the phone's native picker.
  if (event.detail === 0) preferredLanguage.focus();
});

const aiForm = query<HTMLFormElement>('[data-action="ai"]');
const xtreamForm = query<HTMLFormElement>('[data-action="xtream"]');
const xtreamLoadCategories = byId<HTMLButtonElement>('xtream-load-categories');
const xtreamCategories = byId('xtream-categories');
const appSettingsForm = byId<HTMLFormElement>('app-settings-form');
const appSettingsControls = byId('app-settings-controls');
const epgSourceList = byId('epg-source-list');
const addEpgSource = byId<HTMLButtonElement>('add-epg-source');

let uploadedSources: Record<string, UploadedSource> = {};
let manualEpgSources: ManualEpgSource[] = [];
let epgPlaylists: Array<{ id: string; name: string }> = [];
let epgDirty = false;
let lastState: Partial<SetupState> | null = null;
let loadedCategories: { live: SetupCategory[]; vod: SetupCategory[]; series: SetupCategory[] } | null = null;

function closeLanguageMenu(): void {
  languageMenu.hidden = true;
  languageTrigger.setAttribute('aria-expanded', 'false');
}

function renderLanguageMenu(): void {
  clear(languageMenu);
  const current = locale();
  (Object.keys(LOCALE_CODES) as Locale[]).forEach((value) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = `language-option${value === current ? ' active' : ''}`;
    option.setAttribute('role', 'menuitemradio');
    option.setAttribute('aria-checked', value === current ? 'true' : 'false');
    option.dataset.locale = value;
    option.textContent = localeName(value);
    languageMenu.appendChild(option);
  });
  languageCurrent.textContent = LOCALE_CODES[current];
  languageTrigger.setAttribute('aria-label', `Language: ${localeName(current)}`);
  languageTrigger.setAttribute('title', localeName(current));
}

export function setStaticMessages(): void {
  document.documentElement.lang = locale();
  if (!languageEditor.hidden && !languageResults.childElementCount) renderLanguageResults();
  renderLanguageMenu();
  document.title = tr('title');
  query('meta[name="description"]').setAttribute('content', tr('subtitle'));
  query('.pair-title').textContent = tr('pairTitle');
  query('.pair-instructions').textContent = tr('pairInstructions');
  pairCode.setAttribute('aria-label', tr('pairCode'));
  query('.title').textContent = tr('title');
  query('.subtitle').textContent = tr('subtitle');
  document.querySelectorAll('[data-message]').forEach((el) => {
    el.textContent = tr(el.getAttribute('data-message') as MessageKey);
  });
  document.querySelectorAll('[data-placeholder-message]').forEach((el) => {
    el.setAttribute('placeholder', tr(el.getAttribute('data-placeholder-message') as MessageKey));
  });
  query('.primary').textContent = tr('drop');
  query('.or').textContent = tr('or');
  query('.browse').textContent = tr('browse');
  query('.section').textContent = tr('playlists');
  const empty = list.querySelector('.empty');
  if (empty) empty.textContent = tr('empty');
  document.querySelectorAll('[data-label-message]').forEach((el) => {
    const label = tr(el.getAttribute('data-label-message') as MessageKey);
    el.setAttribute('aria-label', label);
    el.setAttribute('title', label);
  });
  renderEpgSources();
  remote.render();
}

languageTrigger.addEventListener('click', () => {
  const opening = languageMenu.hidden;
  languageMenu.hidden = !opening;
  languageTrigger.setAttribute('aria-expanded', opening ? 'true' : 'false');
  if (opening) languageMenu.querySelector<HTMLElement>('.active')?.focus();
});

languageMenu.addEventListener('click', (event) => {
  const option = (event.target as Element).closest<HTMLElement>('[data-locale]');
  const value = option?.dataset.locale;
  if (!value || !isLocale(value)) return;
  setLocale(value);
  closeLanguageMenu();
  pairStatus.textContent = '';
  setStaticMessages();
  // Relabel now, rather than wait on a TV that may be busy.
  relabelSetup();
  languageTrigger.focus();
  if (!setupCard.hidden) void refreshSetupState();
});

// A touch anywhere else closes it, swipes included, which never click.
for (const type of ['click', 'touchstart']) {
  document.addEventListener(type, (event) => {
    if (!(event.target as Element).closest('.language-picker')) closeLanguageMenu();
  }, { passive: true });
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !languageMenu.hidden) {
    closeLanguageMenu();
    languageTrigger.focus();
  }
});

function showSetup(): void {
  pairCard.hidden = true;
  // The Setup tab reads the TV's state itself; another tab reads it once,
  // for a swipe to show.
  if (remote.show(() => void refreshSetupState(), hasAiServer) !== 'setup') void refreshSetupState();
  refresh();
}

function updatePairSlots(): void {
  const activeIndex = Math.min(pairCode.value.length, pairSlots.length - 1);
  pairSlots.forEach((slot, i) => {
    slot.textContent = pairCode.value.charAt(i);
    slot.classList.toggle('filled', i < pairCode.value.length);
    slot.classList.toggle('active', document.activeElement === pairCode && i === activeIndex);
  });
}

pairCode.addEventListener('input', () => {
  pairCode.value = pairCode.value.replace(/[^0-9]/g, '').slice(0, 4);
  updatePairSlots();
  if (pairCode.value.length === 4 && !pairCode.disabled) {
    pairForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }
});
pairCode.addEventListener('focus', updatePairSlots);
pairCode.addEventListener('blur', updatePairSlots);

pairForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (pairCode.disabled || !pairForm.reportValidity()) return;
  pairCode.disabled = true;
  pairStatus.textContent = '';
  fetch(ROUTES.pair, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: pairCode.value }),
  }).then(response => response.json().then((data: { token: string }) => {
    if (!response.ok) throw new Error(response.status === 429 ? 'locked' : 'invalid');
    return data;
  })).then((data) => {
    setSetupToken(data.token);
    showSetup();
  }).catch((error: Error) => {
    pairStatus.textContent = tr(error.message === 'locked' ? 'pairLocked' : 'pairFailed');
    pairCode.disabled = false;
    pairCode.select();
  });
});

function requestSetupAction(payload: SetupActionPayload, onQueued?: () => void): Promise<void> {
  return fetch(authenticatedUrl(ROUTES.setupActions), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).then(response => response.json().then((data: { id: number }) => {
    if (!response.ok) throw new Error('request');
    return data;
  })).then((data) => {
    if (onQueued) onQueued();
    return waitForSetup(data.id, 0);
  });
}

function epgControl(className: string, label: string, disabled: boolean, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `epg-source-control ${className}`;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.disabled = disabled;
  button.onclick = onClick;
  return button;
}

function renderEpgScopeOptions(source: ManualEpgSource): HTMLDivElement {
  const scopeLabel = document.createElement('div');
  scopeLabel.className = 'epg-scope-label';
  scopeLabel.textContent = tr('appliesTo');
  const options = document.createElement('div');
  options.className = 'epg-scope-options';
  options.appendChild(scopeLabel);
  const all = document.createElement('button');
  all.type = 'button';
  all.className = `epg-scope-option${source.playlistIds.length === 0 ? ' selected' : ''}`;
  all.textContent = tr('allPlaylists');
  all.onclick = () => {
    source.playlistIds = [];
    epgDirty = true;
    renderEpgSources();
  };
  options.appendChild(all);
  for (const playlist of epgPlaylists) {
    const selected = source.playlistIds.indexOf(playlist.id) >= 0;
    const option = document.createElement('button');
    option.type = 'button';
    option.className = `epg-scope-option${selected ? ' selected' : ''}`;
    option.textContent = playlist.name;
    option.title = playlist.name;
    option.onclick = () => {
      const selectedIndex = source.playlistIds.indexOf(playlist.id);
      if (selectedIndex >= 0) source.playlistIds.splice(selectedIndex, 1);
      else source.playlistIds.push(playlist.id);
      epgDirty = true;
      renderEpgSources();
    };
    options.appendChild(option);
  }
  return options;
}

function renderEpgSources(): void {
  clear(epgSourceList);
  if (manualEpgSources.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'epg-source-empty';
    empty.textContent = tr('noProgramGuideSources');
    epgSourceList.appendChild(empty);
    return;
  }
  manualEpgSources.forEach((source, index) => {
    const row = document.createElement('div');
    row.className = 'epg-source-row';
    const head = document.createElement('div');
    head.className = 'epg-source-head';
    const priority = document.createElement('span');
    priority.className = 'epg-priority';
    priority.textContent = String(index + 1);
    const title = document.createElement('span');
    title.className = 'epg-source-title';
    title.textContent = tr('programGuideUrl');
    head.appendChild(priority);
    head.appendChild(title);
    head.appendChild(epgControl('up', tr('moveUp'), index === 0, () => {
      const previous = manualEpgSources[index - 1];
      manualEpgSources[index - 1] = manualEpgSources[index];
      manualEpgSources[index] = previous;
      epgDirty = true;
      renderEpgSources();
    }));
    head.appendChild(epgControl('down', tr('moveDown'), index === manualEpgSources.length - 1, () => {
      const next = manualEpgSources[index + 1];
      manualEpgSources[index + 1] = manualEpgSources[index];
      manualEpgSources[index] = next;
      epgDirty = true;
      renderEpgSources();
    }));
    head.appendChild(epgControl('remove', tr('remove'), false, () => {
      manualEpgSources.splice(index, 1);
      epgDirty = true;
      renderEpgSources();
    }));
    row.appendChild(head);

    const label = document.createElement('label');
    label.className = 'config-field';
    const labelText = document.createElement('span');
    labelText.textContent = tr('xmltvUrl');
    const input = document.createElement('input');
    input.className = 'config-input epg-url-input';
    input.type = 'url';
    input.required = true;
    input.placeholder = 'https://example.com/epg.xml';
    input.value = source.url;
    input.oninput = () => {
      source.url = input.value;
      epgDirty = true;
    };
    label.appendChild(labelText);
    label.appendChild(input);
    row.appendChild(label);

    row.appendChild(renderEpgScopeOptions(source));
    epgSourceList.appendChild(row);
  });
}

function refreshDirtyEpgScopes(): void {
  const rows = epgSourceList.querySelectorAll('.epg-source-row');
  manualEpgSources.forEach((source, index) => {
    source.playlistIds = source.playlistIds.filter(id => epgPlaylists.some(playlist => playlist.id === id));
    const current = rows[index] && rows[index].querySelector('.epg-scope-options');
    if (current && current.parentNode) current.parentNode.replaceChild(renderEpgScopeOptions(source), current);
  });
}

// Saves a form through the TV: saving, applying on the TV, then saved or failed.
function save(form: HTMLFormElement, payload: SetupActionPayload, afterQueued: () => void, onSaved?: () => void): void {
  const button = query<HTMLButtonElement>('.config-save', form);
  const status = query('.config-status', form);
  button.disabled = true;
  status.className = 'config-status';
  setMessage(status, 'saving');
  requestSetupAction(payload, () => {
    setMessage(status, 'applyingOnTv');
  }).then(() => {
    afterQueued();
    return refreshSetupState();
  }).then(() => {
    if (onSaved) onSaved();
    status.className = 'config-status ok';
    setMessage(status, 'savedToTv');
    button.disabled = false;
  }).catch((error: Error) => {
    status.className = 'config-status err';
    setMessage(status, error.message === 'timeout' ? 'setupTimedOut' : 'setupFailed');
    button.disabled = false;
  });
}

function submitEpgSetup(form: HTMLFormElement): void {
  if (!form.reportValidity()) return;
  const status = query('.config-status', form);
  const sources = manualEpgSources.map(source => ({ url: source.url.trim(), playlistIds: source.playlistIds.slice() }));
  const seenUrls: Record<string, true> = {};
  for (let i = 0; i < sources.length; i += 1) {
    if (seenUrls[sources[i].url]) {
      status.className = 'config-status err';
      setMessage(status, 'duplicateProgramGuideSource');
      epgSourceList.querySelectorAll<HTMLInputElement>('.epg-url-input')[i].focus();
      return;
    }
    seenUrls[sources[i].url] = true;
  }
  save(form, { type: 'manual-epg-sources', sources }, () => { epgDirty = false; });
}

type CategoryKind = 'live' | 'vod' | 'series';
const CATEGORY_KINDS: Array<{
  kind: CategoryKind;
  titleKey: MessageKey;
  field: 'liveCategories' | 'vodCategories' | 'seriesCategories';
}> = [
  { kind: 'live', titleKey: 'liveCategories', field: 'liveCategories' },
  { kind: 'vod', titleKey: 'moviesCategoriesTitle', field: 'vodCategories' },
  { kind: 'series', titleKey: 'seriesCategoriesTitle', field: 'seriesCategories' },
];

function normalizeServerUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function findXtreamAccount(serverUrl: string, username: string):
  SetupState['xtreamAccounts'][number] | undefined {
  if (!lastState) return undefined;
  const normalized = normalizeServerUrl(serverUrl);
  const name = username.trim();
  for (const account of lastState.xtreamAccounts || []) {
    if (normalizeServerUrl(account.serverUrl) === normalized && account.username === name) return account;
  }
  return undefined;
}

function categoryChecked(category: SetupCategory, filter: SetupCategoryFilter | undefined): boolean {
  if (!filter) return true;
  const listed = filter.ids.indexOf(category.id) >= 0;
  return filter.mode === 'include' ? listed : !listed;
}

function updateCategoryCount(kind: CategoryKind): void {
  const section = xtreamCategories.querySelector<HTMLElement>(`[data-cat-section="${kind}"]`);
  if (!section) return;
  const countEl = section.querySelector('.xtream-category-count');
  if (!countEl) return;
  let checked = 0;
  section.querySelectorAll<HTMLInputElement>('input[data-cat-kind]').forEach((input) => {
    if (input.checked) checked += 1;
  });
  countEl.textContent = tr('categoriesSelected', { count: checked });
}

function clearLoadedCategories(): void {
  loadedCategories = null;
  clear(xtreamCategories);
  xtreamCategories.hidden = true;
}

function renderXtreamCategories(
  data: { live: SetupCategory[]; vod: SetupCategory[]; series: SetupCategory[] },
  serverUrl: string,
  username: string,
): void {
  loadedCategories = { live: data.live || [], vod: data.vod || [], series: data.series || [] };
  clear(xtreamCategories);
  const account = findXtreamAccount(serverUrl, username);
  for (const info of CATEGORY_KINDS) {
    const kind = info.kind;
    const categories = loadedCategories[kind];
    const filter = account ? account[info.field] : undefined;
    const section = document.createElement('div');
    section.className = 'xtream-category-section';
    section.dataset.catSection = kind;
    const title = document.createElement('div');
    title.className = 'xtream-category-title';
    title.textContent = tr(info.titleKey);
    section.appendChild(title);
    const count = document.createElement('div');
    count.className = 'xtream-category-count';
    section.appendChild(count);
    const searchLabel = document.createElement('label');
    searchLabel.className = 'config-field';
    const searchText = document.createElement('span');
    searchText.textContent = tr('searchCategories');
    searchLabel.appendChild(searchText);
    const search = document.createElement('input');
    search.className = 'config-input';
    search.type = 'search';
    search.placeholder = tr('searchCategories');
    search.setAttribute('aria-label', tr('searchCategories'));
    search.dataset.catSearch = kind;
    searchLabel.appendChild(search);
    section.appendChild(searchLabel);
    const listEl = document.createElement('div');
    listEl.className = 'xtream-category-list';
    for (const category of categories) {
      const row = document.createElement('label');
      row.className = 'xtream-category-row';
      row.dataset.catSearchText = category.name.toLowerCase();
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.dataset.catKind = kind;
      input.dataset.catId = category.id;
      input.checked = categoryChecked(category, filter);
      input.addEventListener('change', () => updateCategoryCount(kind));
      const text = document.createElement('span');
      text.textContent = category.name;
      row.appendChild(input);
      row.appendChild(text);
      listEl.appendChild(row);
    }
    search.addEventListener('input', () => {
      const queryText = search.value.trim().toLowerCase();
      listEl.querySelectorAll<HTMLElement>('.xtream-category-row').forEach((row) => {
        const name = row.dataset.catSearchText || '';
        row.hidden = queryText === '' || name.indexOf(queryText) >= 0 ? false : true;
      });
    });
    section.appendChild(listEl);
    xtreamCategories.appendChild(section);
    updateCategoryCount(kind);
  }
  xtreamCategories.hidden = false;
}

xtreamLoadCategories.addEventListener('click', () => {
  const status = query('.config-status', xtreamForm);
  const serverUrl = field(xtreamForm, 'serverUrl').value.trim();
  const username = field(xtreamForm, 'username').value.trim();
  const password = field(xtreamForm, 'password').value;
  if (!xtreamForm.reportValidity() || !serverUrl || !username || !password) {
    status.className = 'config-status err';
    setMessage(status, 'categoriesLoadFailed');
    return;
  }
  xtreamLoadCategories.disabled = true;
  status.className = 'config-status';
  setMessage(status, 'categoriesLoading');
  fetch(authenticatedUrl(ROUTES.setupXtreamCategories), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serverUrl, username, password }),
  }).then(response => response.json().then((data: {
    live: SetupCategory[]; vod: SetupCategory[]; series: SetupCategory[];
  }) => {
    if (!response.ok) throw new Error('categories');
    return data;
  })).then((data) => {
    xtreamLoadCategories.disabled = false;
    status.textContent = '';
    status.dataset.messageKey = '';
    status.dataset.messageDetail = '';
    renderXtreamCategories(data, serverUrl, username);
  }).catch(() => {
    xtreamLoadCategories.disabled = false;
    status.className = 'config-status err';
    setMessage(status, 'categoriesLoadFailed');
  });
});

function submitXtreamSetup(form: HTMLFormElement): void {
  if (!form.reportValidity()) return;
  const status = query('.config-status', form);
  const serverUrl = field(form, 'serverUrl').value;
  const username = field(form, 'username').value;
  const password = field(form, 'password').value;
  if (loadedCategories && !xtreamCategories.hidden) {
    const unticked: Record<string, string[]> = {};
    for (const info of CATEGORY_KINDS) {
      const checkedIds: string[] = [];
      const untickedIds: string[] = [];
      xtreamCategories.querySelectorAll<HTMLInputElement>(`input[data-cat-kind="${info.kind}"]`)
        .forEach((input) => {
          if (input.checked) checkedIds.push(input.dataset.catId || '');
          else untickedIds.push(input.dataset.catId || '');
        });
      unticked[info.kind] = untickedIds;
      if (checkedIds.length === 0) {
        status.className = 'config-status err';
        setMessage(status, 'selectCategory');
        return;
      }
    }
    const matched = findXtreamAccount(serverUrl, username);
    if (matched) {
      const payload: Extract<SetupActionPayload, { type: 'set-xtream-categories' }> = {
        type: 'set-xtream-categories',
        accountId: matched.id,
        liveCategories: unticked.live.length ? { mode: 'exclude', ids: unticked.live.slice() } : null,
        vodCategories: unticked.vod.length ? { mode: 'exclude', ids: unticked.vod.slice() } : null,
        seriesCategories: unticked.series.length ? { mode: 'exclude', ids: unticked.series.slice() } : null,
      };
      save(form, payload, () => { /* the TV took it */ }, () => {
        clearLoadedCategories();
        form.reset();
      });
      return;
    }
    const payload: Extract<SetupActionPayload, { type: 'xtream' }> = {
      type: 'xtream', serverUrl, username, password,
    };
    if (unticked.live.length) payload.liveCategories = { mode: 'exclude', ids: unticked.live.slice() };
    if (unticked.vod.length) payload.vodCategories = { mode: 'exclude', ids: unticked.vod.slice() };
    if (unticked.series.length) payload.seriesCategories = { mode: 'exclude', ids: unticked.series.slice() };
    save(form, payload, () => { /* the TV took it */ }, () => {
      clearLoadedCategories();
      form.reset();
    });
    return;
  }
  const payload: Record<string, string> = { type: 'xtream' };
  form.querySelectorAll<Field>('[name]').forEach((input) => {
    payload[input.name] = input.value;
  });
  save(form, payload as unknown as SetupActionPayload, () => { /* the TV took it */ }, () => form.reset());
}

function settingsLabel(key: MessageKey): HTMLSpanElement {
  const span = document.createElement('span');
  span.textContent = tr(key);
  return span;
}

function addOption(select: HTMLSelectElement, value: string, text: string): void {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = text;
  select.appendChild(option);
}

function fillSelect(select: HTMLSelectElement, options: Array<{ value: string; text: string }>, value: string): void {
  let found = false;
  for (const option of options) {
    addOption(select, option.value, option.text);
    if (option.value === value) found = true;
  }
  if (!found && value) addOption(select, value, value);
  select.value = value;
}

function valueOptions(values: string[]): Array<{ value: string; text: string }> {
  return values.map(value => ({ value, text: value }));
}

function settingsSelect(
  name: string, labelKey: MessageKey, options: Array<{ value: string; text: string }>, value: string,
): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'config-field';
  label.appendChild(settingsLabel(labelKey));
  const select = document.createElement('select');
  select.className = 'config-input';
  select.name = name;
  fillSelect(select, options, value);
  label.appendChild(select);
  return label;
}

function settingsCheckbox(name: string, labelKey: MessageKey, checked: boolean): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'config-field';
  label.appendChild(settingsLabel(labelKey));
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'config-checkbox';
  input.name = name;
  input.checked = checked;
  label.appendChild(input);
  return label;
}

function settingsNumber(name: string, labelKey: MessageKey, value: number): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'config-field';
  label.appendChild(settingsLabel(labelKey));
  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'config-input';
  input.name = name;
  input.value = String(value);
  label.appendChild(input);
  return label;
}

function seedSelectControl(
  datasetName: 'seed' | 'field', datasetValue: string, labelKey: MessageKey,
  options: Array<{ value: string; text: string }>, value: string,
): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'config-field';
  label.appendChild(settingsLabel(labelKey));
  const select = document.createElement('select');
  select.className = 'config-input';
  select.dataset[datasetName] = datasetValue;
  fillSelect(select, options, value);
  label.appendChild(select);
  return label;
}

function seedColorControl(seed: string, labelKey: MessageKey, value: string): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'config-field';
  label.appendChild(settingsLabel(labelKey));
  const input = document.createElement('input');
  input.type = 'color';
  input.className = 'config-input';
  input.dataset.seed = seed;
  input.value = value;
  label.appendChild(input);
  return label;
}

function seedCheckboxControl(seed: string, labelKey: MessageKey, checked: boolean): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'config-field';
  label.appendChild(settingsLabel(labelKey));
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'config-checkbox';
  input.dataset.seed = seed;
  input.checked = checked;
  label.appendChild(input);
  return label;
}

function customTextControl(fieldName: string, labelKey: MessageKey, value: string): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'config-field';
  label.appendChild(settingsLabel(labelKey));
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'config-input';
  input.dataset.field = fieldName;
  input.value = value;
  label.appendChild(input);
  return label;
}

function customEditorValue(editor: HTMLElement, seed: string): string {
  const element = editor.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-seed="${seed}"]`);
  return element ? element.value : '';
}

function customEditorChecked(editor: HTMLElement, seed: string): boolean {
  const element = editor.querySelector<HTMLInputElement>(`[data-seed="${seed}"]`);
  return !!element && element.checked;
}

function collectCustomThemes(): SetupCustomTheme[] {
  const themes: SetupCustomTheme[] = [];
  appSettingsControls.querySelectorAll<HTMLElement>('[data-custom-index]').forEach((editor) => {
    const nameEl = editor.querySelector<HTMLInputElement>('[data-field="name"]');
    const baseEl = editor.querySelector<HTMLSelectElement>('[data-field="base"]');
    const seeds: SetupCustomThemeSeeds = {
      mode: customEditorValue(editor, 'mode'),
      accent: customEditorValue(editor, 'accent'),
      background: customEditorValue(editor, 'background'),
      elevation: parseInt(customEditorValue(editor, 'elevation'), 10) || 0,
      highContrast: customEditorChecked(editor, 'highContrast'),
      focus: customEditorValue(editor, 'focus'),
      glow: parseInt(customEditorValue(editor, 'glow'), 10) || 0,
      radius: parseInt(customEditorValue(editor, 'radius'), 10) || 0,
      font: customEditorValue(editor, 'font'),
      weight: customEditorValue(editor, 'weight'),
      overlayOpacity: parseInt(customEditorValue(editor, 'overlayOpacity'), 10) || 0,
      overlayBlur: customEditorChecked(editor, 'overlayBlur'),
      past: customEditorValue(editor, 'past'),
      live: customEditorValue(editor, 'live'),
      future: customEditorValue(editor, 'future'),
    };
    themes.push({
      id: editor.dataset.customId || '',
      name: nameEl ? nameEl.value : '',
      base: baseEl ? baseEl.value : '',
      seeds,
    });
  });
  return themes;
}

function renderCustomThemeSection(
  container: HTMLElement, themes: SetupCustomTheme[], builtin: Array<{ id: string; name: string }>,
): void {
  clear(container);
  themes.forEach((theme, index) => {
    const editor = document.createElement('div');
    editor.className = 'custom-theme-editor';
    editor.dataset.customIndex = String(index);
    editor.dataset.customId = theme.id;
    editor.appendChild(customTextControl('name', 'themeName', theme.name));
    editor.appendChild(seedSelectControl(
      'field', 'base', 'baseTheme', builtin.map(item => ({ value: item.id, text: item.name })), theme.base));
    editor.appendChild(seedSelectControl('seed', 'mode', 'mode', valueOptions(['dark', 'light']), theme.seeds.mode));
    editor.appendChild(seedColorControl('accent', 'accentColor', theme.seeds.accent));
    editor.appendChild(seedColorControl('background', 'backgroundColor', theme.seeds.background));
    editor.appendChild(seedSelectControl('seed', 'elevation', 'elevation', valueOptions(['0', '1', '2']), String(theme.seeds.elevation)));
    editor.appendChild(seedCheckboxControl('highContrast', 'contrast', theme.seeds.highContrast));
    editor.appendChild(seedSelectControl('seed', 'focus', 'focusColor', valueOptions(['accent', 'contrast']), theme.seeds.focus));
    editor.appendChild(seedSelectControl('seed', 'glow', 'glow', valueOptions(['0', '1', '2']), String(theme.seeds.glow)));
    editor.appendChild(seedSelectControl('seed', 'radius', 'cornerRadius', valueOptions(['0', '4', '8', '12', '16']), String(theme.seeds.radius)));
    editor.appendChild(seedSelectControl('seed', 'font', 'font', valueOptions(['default', 'lg-condensed', 'museo-sans', 'miso', 'serif']), theme.seeds.font));
    editor.appendChild(seedSelectControl('seed', 'weight', 'weight', valueOptions(['light', 'regular']), theme.seeds.weight));
    editor.appendChild(seedSelectControl('seed', 'overlayOpacity', 'overlayOpacity', valueOptions(['60', '75', '90', '100']), String(theme.seeds.overlayOpacity)));
    editor.appendChild(seedCheckboxControl('overlayBlur', 'overlayBlur', theme.seeds.overlayBlur));
    editor.appendChild(seedColorControl('past', 'pastPrograms', theme.seeds.past));
    editor.appendChild(seedColorControl('live', 'livePrograms', theme.seeds.live));
    editor.appendChild(seedColorControl('future', 'futurePrograms', theme.seeds.future));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'configured-remove';
    remove.textContent = tr('removeTheme');
    remove.addEventListener('click', () => {
      const current = collectCustomThemes();
      current.splice(index, 1);
      appSettingsForm.dataset.dirty = 'true';
      appSettingsForm.dataset.customDirty = 'true';
      renderCustomThemeSection(container, current, builtin);
    });
    editor.appendChild(remove);
    container.appendChild(editor);
  });
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'config-load';
  add.textContent = tr('addTheme');
  add.disabled = themes.length >= 3;
  add.addEventListener('click', () => {
    const current = collectCustomThemes();
    if (current.length >= 3) return;
    const settings = lastState && lastState.settings;
    const themeField = appSettingsForm.querySelector<HTMLSelectElement>('[name="theme"]');
    const currentTheme = themeField ? themeField.value : settings ? settings.theme : '';
    let isBuiltin = false;
    for (const item of builtin) if (item.id === currentTheme) isBuiltin = true;
    const seeds: SetupCustomThemeSeeds = current.length
      ? Object.assign({}, current[0].seeds)
      : {
          mode: 'dark', accent: '#ffffff', background: '#000000', elevation: 1, highContrast: false,
          focus: 'accent', glow: 1, radius: 8, font: 'default', weight: 'regular',
          overlayOpacity: 90, overlayBlur: true, past: '#666666', live: '#ffffff', future: '#888888',
        };
    current.push({
      id: `custom-${Date.now().toString(36)}`,
      name: tr('defaultThemeName', { number: current.length + 1 }),
      base: isBuiltin ? currentTheme : 'midnight',
      seeds,
    });
    appSettingsForm.dataset.dirty = 'true';
    appSettingsForm.dataset.customDirty = 'true';
    renderCustomThemeSection(container, current, builtin);
  });
  container.appendChild(add);
}

function collectEpgOffsets(): Record<string, number> {
  const offsets: Record<string, number> = {};
  appSettingsControls.querySelectorAll<HTMLInputElement>('[data-offset-url]').forEach((input) => {
    const url = input.dataset.offsetUrl || '';
    const value = parseInt(input.value, 10);
    if (url) offsets[url] = isNaN(value) ? 0 : value;
  });
  return offsets;
}

function currentAppSettings(): AppSettingsState | undefined {
  const settings = lastState && lastState.settings;
  if (!settings) return undefined;
  if (!appSettingsControls.childElementCount) return settings;
  const merged = {} as AppSettingsState;
  const mergedRecord = merged as unknown as Record<string, unknown>;
  const settingsRecord = settings as unknown as Record<string, unknown>;
  for (const key of Object.keys(settings)) mergedRecord[key] = settingsRecord[key];
  const selectNames = [
    'theme', 'locale', 'overlayStyle', 'textSize', 'animationMode', 'guideLayout',
    'tzMode', 'channelCycleMode', 'videoQuality', 'headerPlayback',
  ];
  for (const name of selectNames) {
    const element = appSettingsForm.querySelector<HTMLSelectElement>(`[name="${name}"]`);
    if (element) mergedRecord[name] = element.value;
  }
  const checkboxNames = ['autoPlay', 'livePreview', 'aiEnabled', 'aiSearchExpansion', 'aiProgramGenres'];
  for (const name of checkboxNames) {
    const element = appSettingsForm.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (element) mergedRecord[name] = element.checked;
  }
  const numberNames = [
    'liveReconnectAttempts', 'numberEntryOsdTimeoutMs', 'playerOsdTimeoutMs', 'playlistRefreshHours',
    'epgRefreshHours', 'xtreamCatalogRefreshHours', 'aiDailyRequestCap', 'aiDailyTokenCap', 'aiContextTokens',
  ];
  for (const name of numberNames) {
    const element = appSettingsForm.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (element) mergedRecord[name] = parseInt(element.value, 10);
  }
  if (appSettingsControls.querySelector('[data-custom-index]')) merged.customThemes = collectCustomThemes();
  if (appSettingsControls.querySelector('[data-offset-url]')) merged.epgOffsets = collectEpgOffsets();
  return merged;
}

function renderAppSettings(settings: AppSettingsState | undefined): void {
  if (!settings) return;
  if (appSettingsForm.dataset.dirty) return;
  clear(appSettingsControls);
  const customThemes = settings.customThemes || [];
  const builtin = settings.themes || [];
  const themeOptions = builtin.map(item => ({ value: item.id, text: item.name }))
    .concat(customThemes.map(item => ({ value: item.id, text: item.name })));
  appSettingsControls.appendChild(settingsSelect('theme', 'theme', themeOptions, settings.theme));
  const localeOptions = [{ value: 'system', text: tr('system') }];
  (Object.keys(LOCALE_CODES) as Locale[]).forEach((code) => {
    localeOptions.push({ value: code, text: localeName(code) });
  });
  appSettingsControls.appendChild(settingsSelect('locale', 'language', localeOptions, settings.locale));
  appSettingsControls.appendChild(settingsSelect('overlayStyle', 'overlayStyle', valueOptions(['dark', 'frosted']), settings.overlayStyle));
  appSettingsControls.appendChild(settingsSelect('textSize', 'textSize', valueOptions(['80', '90', '100', '110', '120', '130', '140', '150']), settings.textSize));
  appSettingsControls.appendChild(settingsSelect('animationMode', 'animationMode', valueOptions(['essential', 'reduced', 'full']), settings.animationMode));
  appSettingsControls.appendChild(settingsSelect('guideLayout', 'guideLayout', valueOptions(['schedule', 'timeline']), settings.guideLayout));
  appSettingsControls.appendChild(settingsSelect('tzMode', 'timeZone', valueOptions(['device', 'feed']), settings.tzMode));
  appSettingsControls.appendChild(settingsSelect('channelCycleMode', 'channelCycleMode', valueOptions(['global', 'active']), settings.channelCycleMode));
  appSettingsControls.appendChild(settingsSelect('videoQuality', 'videoQuality', valueOptions(['auto', 'highest', 'max2160', 'max1080', 'max720', 'lowest']), settings.videoQuality));
  appSettingsControls.appendChild(settingsSelect('headerPlayback', 'headerPlayback', valueOptions(['off', 'luna', 'proxy']), settings.headerPlayback));
  appSettingsControls.appendChild(settingsCheckbox('autoPlay', 'autoPlay', settings.autoPlay));
  appSettingsControls.appendChild(settingsCheckbox('livePreview', 'livePreview', settings.livePreview));
  appSettingsControls.appendChild(settingsCheckbox('aiEnabled', 'aiEnabled', settings.aiEnabled));
  appSettingsControls.appendChild(settingsCheckbox('aiSearchExpansion', 'aiSearchExpansion', settings.aiSearchExpansion));
  appSettingsControls.appendChild(settingsCheckbox('aiProgramGenres', 'aiProgramGenres', settings.aiProgramGenres));
  appSettingsControls.appendChild(settingsNumber('liveReconnectAttempts', 'liveReconnectAttempts', settings.liveReconnectAttempts));
  appSettingsControls.appendChild(settingsNumber('numberEntryOsdTimeoutMs', 'numberEntryOsdTimeoutMs', settings.numberEntryOsdTimeoutMs));
  appSettingsControls.appendChild(settingsNumber('playerOsdTimeoutMs', 'playerOsdTimeoutMs', settings.playerOsdTimeoutMs));
  appSettingsControls.appendChild(settingsNumber('playlistRefreshHours', 'playlistRefreshHours', settings.playlistRefreshHours));
  appSettingsControls.appendChild(settingsNumber('epgRefreshHours', 'epgRefreshHours', settings.epgRefreshHours));
  appSettingsControls.appendChild(settingsNumber('xtreamCatalogRefreshHours', 'xtreamCatalogRefreshHours', settings.xtreamCatalogRefreshHours));
  appSettingsControls.appendChild(settingsNumber('aiDailyRequestCap', 'aiDailyRequestCap', settings.aiDailyRequestCap));
  appSettingsControls.appendChild(settingsNumber('aiDailyTokenCap', 'aiDailyTokenCap', settings.aiDailyTokenCap));
  appSettingsControls.appendChild(settingsNumber('aiContextTokens', 'aiContextTokens', settings.aiContextTokens));
  const customHeading = document.createElement('div');
  customHeading.className = 'app-settings-heading';
  customHeading.textContent = tr('customThemes');
  appSettingsControls.appendChild(customHeading);
  const customContainer = document.createElement('div');
  appSettingsControls.appendChild(customContainer);
  renderCustomThemeSection(customContainer, customThemes, builtin);
  const offsets = settings.epgOffsets || {};
  const offsetUrls = Object.keys(offsets);
  if (offsetUrls.length) {
    const heading = document.createElement('div');
    heading.className = 'app-settings-heading';
    heading.textContent = tr('epgOffsetMinutes');
    appSettingsControls.appendChild(heading);
    for (const url of offsetUrls) {
      const row = document.createElement('div');
      row.className = 'epg-offset-row';
      const urlEl = document.createElement('div');
      urlEl.className = 'epg-offset-url';
      urlEl.textContent = url;
      row.appendChild(urlEl);
      const label = document.createElement('label');
      label.className = 'config-field';
      label.appendChild(settingsLabel('epgOffsetMinutes'));
      const input = document.createElement('input');
      input.className = 'config-input';
      input.type = 'number';
      input.dataset.offsetUrl = url;
      input.value = String(offsets[url]);
      label.appendChild(input);
      row.appendChild(label);
      appSettingsControls.appendChild(row);
    }
  }
}

function markAppSettingsDirty(event: Event): void {
  appSettingsForm.dataset.dirty = 'true';
  const target = event.target as HTMLElement;
  if (!target.dataset) return;
  if (target.dataset.seed !== undefined || target.dataset.field !== undefined) {
    appSettingsForm.dataset.customDirty = 'true';
  } else if (target.closest && target.closest('[data-custom-index]')) {
    appSettingsForm.dataset.customDirty = 'true';
  }
  if (target.dataset.offsetUrl !== undefined) appSettingsForm.dataset.offsetDirty = 'true';
}
appSettingsForm.addEventListener('input', markAppSettingsDirty);
appSettingsForm.addEventListener('change', markAppSettingsDirty);

function submitAppSettingsSetup(form: HTMLFormElement): void {
  if (!form.reportValidity()) return;
  const settings = lastState && lastState.settings;
  if (!settings) return;
  const patch: Partial<AppSettingsState> = {};
  const patchRecord = patch as unknown as Record<string, unknown>;
  const settingsRecord = settings as unknown as Record<string, unknown>;
  const selectNames = [
    'theme', 'locale', 'overlayStyle', 'textSize', 'animationMode', 'guideLayout',
    'tzMode', 'channelCycleMode', 'videoQuality', 'headerPlayback',
  ];
  for (const name of selectNames) {
    const element = form.querySelector<HTMLSelectElement>(`[name="${name}"]`);
    if (element && element.value !== settingsRecord[name]) patchRecord[name] = element.value;
  }
  const checkboxNames = ['autoPlay', 'livePreview', 'aiEnabled', 'aiSearchExpansion', 'aiProgramGenres'];
  for (const name of checkboxNames) {
    const element = form.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (element && element.checked !== settingsRecord[name]) patchRecord[name] = element.checked;
  }
  const numberNames = [
    'liveReconnectAttempts', 'numberEntryOsdTimeoutMs', 'playerOsdTimeoutMs', 'playlistRefreshHours',
    'epgRefreshHours', 'xtreamCatalogRefreshHours', 'aiDailyRequestCap', 'aiDailyTokenCap', 'aiContextTokens',
  ];
  for (const name of numberNames) {
    const element = form.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (!element) continue;
    const value = parseInt(element.value, 10);
    if (!isNaN(value) && value !== settingsRecord[name]) patchRecord[name] = value;
  }
  const customThemes = collectCustomThemes();
  if (form.dataset.customDirty || customThemes.length !== (settings.customThemes || []).length) {
    if (JSON.stringify(customThemes) !== JSON.stringify(settings.customThemes || [])) {
      patch.customThemes = customThemes;
    }
  }
  if (form.dataset.offsetDirty) {
    const offsets = collectEpgOffsets();
    if (JSON.stringify(offsets) !== JSON.stringify(settings.epgOffsets || {})) patch.epgOffsets = offsets;
  }
  save(form, { type: 'app-settings', patch }, () => { /* the TV took it */ }, () => {
    form.dataset.dirty = '';
    form.dataset.customDirty = '';
    form.dataset.offsetDirty = '';
    if (lastState && lastState.settings) renderAppSettings(lastState.settings);
  });
}

function submitSetup(form: HTMLFormElement): void {
  const action = form.getAttribute('data-action');
  if (action === 'app-settings') {
    submitAppSettingsSetup(form);
    return;
  }
  if (action === 'xtream') {
    submitXtreamSetup(form);
    return;
  }
  if (action === 'online-subtitles') {
    submitSubtitleSetup(form);
    return;
  }
  if (action === 'manual-epg-sources') {
    submitEpgSetup(form);
    return;
  }
  if (action === 'ai') {
    submitAiSetup(form);
    return;
  }
  if (!form.reportValidity()) return;
  const payload: Record<string, string> = { type: action || '' };
  form.querySelectorAll<Field>('[name]').forEach((input) => {
    payload[input.name] = input.value;
  });
  save(form, payload as unknown as SetupActionPayload, () => { /* the TV took it */ }, () => form.reset());
}

function clearMarks(form: HTMLFormElement, cleared: boolean): void {
  Array.from(form.elements).forEach((element) => {
    const input = element as HTMLElement;
    if (!input.dataset) return;
    input.dataset.dirty = '';
    if (cleared) input.dataset.cleared = '';
  });
}

// What a secret field sends: nothing when untouched or still masked, '' when
// cleared, else the new text.
function credentialUpdate(form: HTMLFormElement, name: string, keepCleared = false): string | undefined {
  const input = field(form, name);
  if (!input.dataset.dirty || input.value === CREDENTIAL_MASK) return undefined;
  // A mask this page hid for a new address is left to the TV, which keeps
  // or drops the key against the server it actually stores.
  if (keepCleared && input.dataset.cleared && !input.value) return undefined;
  if (/^\**$/.test(input.value)) return '';
  return input.value.trim();
}

function submitSubtitleSetup(form: HTMLFormElement): void {
  if (preferredLanguage.value === 'more') {
    languageSearch.focus();
    return;
  }
  const textUpdate = (name: string): string | undefined => {
    const input = field(form, name);
    return input.dataset.dirty ? input.value.trim() : undefined;
  };
  const payload: Extract<SetupActionPayload, { type: 'online-subtitles' }> = {
    type: 'online-subtitles',
    preferredLanguage: preferredLanguage.value,
  };
  const subdlApiKey = credentialUpdate(form, 'subdlApiKey');
  const assrtApiKey = credentialUpdate(form, 'assrtApiKey');
  if (subdlApiKey !== undefined) payload.subdlApiKey = subdlApiKey;
  if (assrtApiKey !== undefined) payload.assrtApiKey = assrtApiKey;
  const opensubtitles: Record<string, string> = {};
  const osFields: Array<[string, string | undefined]> = [
    ['apiKey', credentialUpdate(form, 'opensubtitlesApiKey')],
    ['username', textUpdate('opensubtitlesUsername')],
    ['password', credentialUpdate(form, 'opensubtitlesPassword')],
  ];
  for (const osField of osFields) if (osField[1] !== undefined) opensubtitles[osField[0]] = osField[1];
  if (Object.keys(opensubtitles).length > 0) payload.opensubtitles = opensubtitles;
  save(form, payload, () => clearMarks(form, false));
}

function submitAiSetup(form: HTMLFormElement): void {
  if (!form.reportValidity()) return;
  const baseUrl = completeServerUrl(field(form, 'baseUrl').value);
  const payload: Extract<SetupActionPayload, { type: 'ai' }> = {
    type: 'ai',
    baseUrl,
    model: field(form, 'aiModel').value.trim(),
  };
  const apiKey = credentialUpdate(form, 'aiApiKey', true);
  const extraHeaders = credentialUpdate(form, 'aiExtraHeaders', true);
  if (apiKey !== undefined) payload.apiKey = apiKey;
  if (extraHeaders !== undefined) payload.extraHeaders = extraHeaders;
  save(form, payload, () => clearMarks(form, true));
}

function sourceSwitch(sourceId: string, enabled: boolean): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `source-switch${enabled ? ' on' : ''}`;
  button.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  button.setAttribute('aria-label', tr(enabled ? 'enabled' : 'disabled'));
  button.title = tr(enabled ? 'enabled' : 'disabled');
  button.onclick = () => {
    button.disabled = true;
    requestSetupAction({ type: 'set-source-enabled', sourceId, enabled: !enabled })
      .then(refreshSetupState)
      .catch(() => { button.disabled = false; });
  };
  return button;
}

function configuredItem(
  kind: string, title: string, detail: string, sourceId: string, enabled: boolean,
  onCategories?: () => void,
): HTMLDivElement {
  const row = document.createElement('div');
  row.className = `configured-item${enabled ? '' : ' source-off'}`;
  const badge = document.createElement('span');
  badge.className = 'config-type';
  badge.textContent = kind;
  const content = document.createElement('div');
  content.className = 'configured-content';
  const name = document.createElement('div');
  name.className = 'configured-name';
  name.textContent = title;
  const info = document.createElement('div');
  info.className = 'configured-detail';
  info.textContent = detail;
  content.appendChild(name);
  content.appendChild(info);
  row.appendChild(badge);
  row.appendChild(content);
  if (sourceId) {
    row.appendChild(sourceSwitch(sourceId, enabled));
    if (onCategories) {
      const categories = document.createElement('button');
      categories.type = 'button';
      categories.className = 'configured-categories';
      categories.textContent = tr('categories');
      categories.onclick = onCategories;
      row.appendChild(categories);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'configured-remove';
    remove.textContent = tr('remove');
    remove.onclick = () => {
      remove.disabled = true;
      remove.textContent = tr('removing');
      requestSetupAction({ type: 'remove-source', sourceId })
        .then(refreshSetupState)
        .catch(() => {
          remove.disabled = false;
          remove.textContent = tr('removeFailed');
        });
    };
    row.appendChild(remove);
  }
  return row;
}

function renderSources(state: Partial<SetupState>): void {
  clear(configuredList);
  let count = 0;
  for (const item of state.playlists || []) {
    configuredList.appendChild(configuredItem('URL', item.name, item.url, item.id, item.enabled !== false));
    count += 1;
  }
  for (const item of state.xtreamAccounts || []) {
    configuredList.appendChild(configuredItem(
      'XC', item.name, `${item.serverUrl} · ${item.username}`, item.id, item.enabled !== false,
      () => {
        field(xtreamForm, 'serverUrl').value = item.serverUrl;
        field(xtreamForm, 'username').value = item.username;
        field(xtreamForm, 'password').value = '';
        clearLoadedCategories();
        const details = xtreamForm.closest('details');
        if (details) (details as HTMLDetailsElement).open = true;
        const status = query('.config-status', xtreamForm);
        status.className = 'config-status';
        setMessage(status, 'enterPasswordToLoadCategories');
        field(xtreamForm, 'password').focus();
      }));
    count += 1;
  }
  if (count === 0) {
    const empty = document.createElement('div');
    empty.className = 'configured-empty';
    empty.textContent = tr('noConfiguredSources');
    configuredList.appendChild(empty);
  }
}

// As the TV decides it: an AI server counts once it has an address and a model.
function hasAiServer(): boolean | null {
  if (!lastState) return null;
  const ai = lastState.ai;
  return !!ai && completeServerUrl(ai.baseUrl || '') !== '' && (ai.model || '').trim() !== '';
}

function renderSetupState(state: Partial<SetupState>): void {
  const hadAiServer = hasAiServer();
  lastState = state;
  // The Search tab's AI hint depends on it.
  if (hasAiServer() !== hadAiServer) remote.render();
  renderSources(state);
  epgPlaylists = [];
  for (const item of state.playlists || []) epgPlaylists.push({ id: item.id, name: item.name });
  for (const item of state.xtreamAccounts || []) epgPlaylists.push({ id: item.id, name: item.name });
  for (const item of state.uploadedPlaylists || []) epgPlaylists.push({ id: item.id, name: item.uploadId });
  if (!epgDirty) {
    manualEpgSources = (state.manualEpgSources || []).map(source => ({
      url: source.url,
      playlistIds: source.playlistIds.slice(),
    }));
    renderEpgSources();
  } else {
    refreshDirtyEpgScopes();
  }
  uploadedSources = {};
  for (const item of state.uploadedPlaylists || []) uploadedSources[item.uploadId] = item;
  refresh();
  renderSubtitleState(state.onlineSubtitles || ({} as OnlineSubtitleState));
  renderAiState(state.ai || ({} as AiState));
  renderAppSettings(state.settings);
}

// New text for what the TV last sent, leaving the forms alone: the state may
// predate a save the TV has not confirmed yet.
// Shows a message that a language change rewrites: the key and any trailing
// detail, such as the server's reason, are kept on the node.
function setMessage(node: HTMLElement, key: MessageKey, detail = ''): void {
  node.dataset.messageKey = key;
  node.dataset.messageDetail = detail;
  node.textContent = tr(key) + detail;
}

function relabelSetup(): void {
  setupCard.querySelectorAll<HTMLElement>('[data-message-key]').forEach((node) => {
    node.textContent = tr(node.dataset.messageKey as MessageKey) + (node.dataset.messageDetail || '');
  });
  if (lastState) {
    renderSources(lastState);
    renderSubtitleStatus(lastState.onlineSubtitles || ({} as OnlineSubtitleState));
    if (lastState.settings) {
      const preserved = currentAppSettings();
      const wasDirty = appSettingsForm.dataset.dirty;
      const wasCustomDirty = appSettingsForm.dataset.customDirty || '';
      const wasOffsetDirty = appSettingsForm.dataset.offsetDirty || '';
      appSettingsForm.dataset.dirty = '';
      appSettingsForm.dataset.customDirty = '';
      appSettingsForm.dataset.offsetDirty = '';
      if (preserved) renderAppSettings(preserved);
      if (wasDirty) appSettingsForm.dataset.dirty = wasDirty;
      if (wasCustomDirty) appSettingsForm.dataset.customDirty = wasCustomDirty;
      if (wasOffsetDirty) appSettingsForm.dataset.offsetDirty = wasOffsetDirty;
    }
  }
  if (setupToken()) refresh();
}

function renderSubtitleState(state: OnlineSubtitleState): void {
  if (!preferredLanguage.dataset.dirty) showPreferredLanguage(state.preferredLanguage || '');
  const setCredential = (name: string, configured: boolean | undefined): void => {
    const input = field(subtitleForm, name);
    if (!input.dataset.dirty) input.value = configured ? CREDENTIAL_MASK : '';
  };
  setCredential('subdlApiKey', state.subdlConfigured);
  setCredential('assrtApiKey', state.assrtConfigured);
  setCredential('opensubtitlesApiKey', state.opensubtitlesApiKeyConfigured === undefined
    ? state.opensubtitlesConfigured : state.opensubtitlesApiKeyConfigured);
  setCredential('opensubtitlesPassword', state.opensubtitlesPasswordConfigured === undefined
    ? state.opensubtitlesConfigured : state.opensubtitlesPasswordConfigured);
  const username = field(subtitleForm, 'opensubtitlesUsername');
  if (!username.dataset.dirty) username.value = state.opensubtitlesUsername || '';
  renderSubtitleStatus(state);
}

function renderSubtitleStatus(state: OnlineSubtitleState): void {
  subtitleState.textContent = [
    `SubDL: ${tr(state.subdlConfigured ? 'configured' : 'notConfigured')}`,
    `Assrt: ${tr(state.assrtConfigured ? 'configured' : 'builtInAccess')}`,
    `OpenSubtitles: ${tr(state.opensubtitlesConfigured ? 'configured' : 'notConfigured')}`,
  ].join(' · ');
}

// A saved key stays on its server: once the address points elsewhere, the
// masked secrets clear so the TV drops them unless they are entered again.
function guardAiSecrets(): void {
  const sameServer = originOf(field(aiForm, 'baseUrl').value) === (aiForm.dataset.origin || '');
  for (const input of [field(aiForm, 'aiApiKey'), field(aiForm, 'aiExtraHeaders')]) {
    if (!sameServer && input.value === CREDENTIAL_MASK && !input.dataset.dirty) {
      input.value = '';
      input.dataset.dirty = 'true';
      input.dataset.cleared = 'true';
    } else if (sameServer && input.dataset.cleared && !input.value) {
      input.value = CREDENTIAL_MASK;
      input.dataset.dirty = '';
      input.dataset.cleared = '';
    }
  }
}

function renderAiState(state: AiState): void {
  const setText = (name: string, value: string | undefined): void => {
    const input = field(aiForm, name);
    if (!input.dataset.dirty) input.value = value || '';
  };
  const setCredential = (name: string, configured: boolean | undefined): void => {
    const input = field(aiForm, name);
    if (input.dataset.dirty) return;
    input.value = configured ? CREDENTIAL_MASK : '';
    // The TV's state now decides what the field shows; nothing to restore.
    input.dataset.cleared = '';
  };
  aiForm.dataset.origin = originOf(state.baseUrl || '');
  setText('baseUrl', state.baseUrl);
  setText('aiModel', state.model);
  setCredential('aiApiKey', state.apiKeyConfigured);
  setCredential('aiExtraHeaders', state.extraHeadersConfigured);
  // A refreshed server may differ from an address being typed.
  guardAiSecrets();
}

export function refreshSetupState(): Promise<void> {
  const sent = setupToken();
  return fetch(authenticatedUrl(ROUTES.setupState)).then((response) => {
    if (response.status === 403) rejectSetupToken(sent);
    if (!response.ok) throw new Error('state');
    return response.json() as Promise<Partial<SetupState>>;
  }).then(renderSetupState).catch(() => {
    // Keep the last synchronized state while the TV is temporarily busy.
  });
}

function waitForSetup(id: number, attempt: number): Promise<void> {
  return fetch(authenticatedUrl(setupActionPath(id)))
    .then(response => response.json().then((data: { pending: boolean }): Promise<void> | void => {
      if (!response.ok) throw new Error('request');
      if (!data.pending) return;
      if (attempt >= 40) throw new Error('timeout');
      return new Promise<void>(resolve => setTimeout(resolve, 250)).then(() => waitForSetup(id, attempt + 1));
    }));
}

document.querySelectorAll<HTMLFormElement>('.config-fields[data-action]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitSetup(form);
  });
});
addEpgSource.addEventListener('click', () => {
  manualEpgSources.push({ url: '', playlistIds: [] });
  epgDirty = true;
  renderEpgSources();
  const inputs = epgSourceList.querySelectorAll<HTMLInputElement>('.epg-url-input');
  inputs[inputs.length - 1].focus();
});
field(aiForm, 'baseUrl').addEventListener('input', guardAiSecrets);
for (const secretForm of [subtitleForm, aiForm]) {
  const markDirty = (event: Event): void => {
    (event.target as HTMLElement).dataset.dirty = 'true';
  };
  secretForm.addEventListener('input', markDirty);
  secretForm.addEventListener('change', markDirty);
  secretForm.addEventListener('focusin', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.value === CREDENTIAL_MASK && input.select) input.select();
  });
  secretForm.addEventListener('keydown', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.value === CREDENTIAL_MASK && (event.key === 'Backspace' || event.key === 'Delete')) {
      event.preventDefault();
      input.value = '';
      input.dataset.dirty = 'true';
    }
  });
  secretForm.addEventListener('beforeinput', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.value === CREDENTIAL_MASK && event.inputType && event.inputType.indexOf('delete') === 0) {
      event.preventDefault();
      input.value = '';
      input.dataset.dirty = 'true';
    }
  });
}

// Drag-over highlight + drop handling. We listen on the whole document for
// dragover/dragleave so the highlight feels reactive across the page, but
// only the drop zone accepts the drop.
for (const type of ['dragenter', 'dragover']) {
  document.addEventListener(type, (event) => {
    event.preventDefault();
    drop.classList.add('drag');
  });
}
document.addEventListener('dragleave', (event) => {
  if (event.target === document || event.relatedTarget == null) drop.classList.remove('drag');
});
document.addEventListener('drop', (event) => {
  event.preventDefault();
  drop.classList.remove('drag');
  const files = event.dataTransfer && event.dataTransfer.files;
  if (files) Array.from(files).forEach(upload);
});
fileEl.addEventListener('change', () => {
  Array.from(fileEl.files || []).forEach(upload);
  fileEl.value = '';
});

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

interface RowOptions {
  name: string;
  sub?: string;
  msg?: string;
  msgClass?: string;
  cls?: string;
  sourceId?: string;
  enabled?: boolean;
  onCancel?: () => void;
}

// Build a single row. Returns the <li>. Layout:
//   [icon] [content: row1=name+size, row2=bar OR msg] [x]
function makeRow(opts: RowOptions): HTMLLIElement {
  const li = document.createElement('li');
  li.className = `item${opts.enabled === false ? ' source-off' : ''}`;
  if (opts.cls) li.classList.add(opts.cls);

  const icon = document.createElement('div');
  icon.className = 'icon';
  icon.textContent = 'M3U';

  const content = document.createElement('div');
  content.className = 'content';

  const row1 = document.createElement('div');
  row1.className = 'row1';
  const name = document.createElement('div');
  name.className = 'name';
  name.appendChild(document.createTextNode(opts.name));
  if (opts.sub) {
    const size = document.createElement('span');
    size.className = 'size';
    size.textContent = `(${opts.sub})`;
    name.appendChild(size);
  }
  row1.appendChild(name);

  const row2 = document.createElement('div');
  row2.className = 'row2';
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.appendChild(document.createElement('i'));
  const msg = document.createElement('div');
  msg.className = 'msg';
  if (opts.msg) msg.textContent = opts.msg;
  if (opts.msgClass) msg.classList.add(opts.msgClass);
  row2.appendChild(bar);
  row2.appendChild(msg);

  content.appendChild(row1);
  content.appendChild(row2);

  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'x';
  x.textContent = '✕';
  if (opts.onCancel) x.onclick = opts.onCancel;

  li.appendChild(icon);
  li.appendChild(content);
  if (opts.sourceId) li.appendChild(sourceSwitch(opts.sourceId, opts.enabled !== false));
  li.appendChild(x);
  return li;
}

// Refresh persisted rows from /uploads. Leaves in-progress and just-finished
// rows (data-id set after success) alone so a stale fetch doesn't wipe them.
function refresh(): void {
  fetch(authenticatedUrl(ROUTES.uploads)).then(response => response.json() as Promise<UploadListItem[]>).then((items) => {
    const existingIds: Record<string, HTMLElement> = {};
    list.querySelectorAll<HTMLElement>('li[data-id]').forEach((node) => {
      existingIds[node.dataset.id as string] = node;
    });
    const seen: Record<string, true> = {};
    for (const item of items) {
      seen[item.id] = true;
      const existing = existingIds[item.id];
      if (existing && !existing.classList.contains('persisted')) continue;
      if (existing) existing.remove();
      const source = uploadedSources[item.id];
      const li = makeRow({
        name: item.name,
        sub: trPlural('channelCount', item.count),
        msg: '✓',
        msgClass: 'ok',
        cls: 'persisted',
        sourceId: source && source.id,
        enabled: !source || source.enabled !== false,
        onCancel: () => {
          fetch(authenticatedUrl(uploadPath(item.id)), { method: 'DELETE' }).then(refresh);
        },
      });
      li.dataset.id = item.id;
      list.appendChild(li);
    }
    // Drop persisted rows whose ids no longer exist on the server.
    Object.keys(existingIds).forEach((id) => {
      if (!seen[id]) existingIds[id].remove();
    });
    maybeShowEmpty();
  }).catch(() => { /* keep stale list on network failure */ });
}

function maybeShowEmpty(): void {
  const rows = list.querySelectorAll('.item');
  const empty = list.querySelector('.empty');
  if (rows.length === 0 && !empty) {
    const placeholder = document.createElement('li');
    placeholder.className = 'empty';
    placeholder.textContent = tr('empty');
    list.appendChild(placeholder);
  } else if (rows.length > 0 && empty) {
    empty.remove();
  }
}

function upload(file: File): void {
  list.querySelector('.empty')?.remove();

  const xhr = new XMLHttpRequest();
  const li = makeRow({
    name: file.name,
    sub: fmtSize(file.size),
    onCancel: () => {
      xhr.abort();
      li.remove();
      maybeShowEmpty();
    },
  });
  list.insertBefore(li, list.firstChild);
  const bar = query('.bar > i', li);
  const msg = query('.msg', li);
  const xBtn = query<HTMLButtonElement>('.x', li);

  xhr.upload.onprogress = (event) => {
    if (!event.lengthComputable) return;
    bar.style.width = `${Math.round(event.loaded / event.total * 100)}%`;
  };
  xhr.onload = () => {
    let data: { id: string; error?: string } | null = null;
    try {
      data = JSON.parse(xhr.responseText);
    } catch {
      // Not JSON: an error page.
    }
    if (xhr.status >= 200 && xhr.status < 300 && data) {
      const id = data.id;
      li.classList.add('done');
      setMessage(msg, 'success');
      msg.classList.add('ok');
      li.dataset.id = id;
      xBtn.onclick = () => {
        fetch(authenticatedUrl(uploadPath(id)), { method: 'DELETE' }).then(refresh);
      };
      setTimeout(refresh, 300);
    } else {
      li.classList.add('err');
      setMessage(msg, 'failed', (data && data.error) || `HTTP ${xhr.status}`);
      msg.classList.add('err');
    }
  };
  xhr.onerror = () => {
    li.classList.add('err');
    setMessage(msg, 'networkError');
    msg.classList.add('err');
  };

  xhr.open('POST', authenticatedUrl(`${ROUTES.uploads}?name=${encodeURIComponent(file.name)}`));
  xhr.setRequestHeader('Content-Type', 'text/plain; charset=utf-8');
  xhr.send(file);
}

function showPairing(): void {
  remote.hide();
  pairCode.value = '';
  pairCode.disabled = false;
  pairStatus.textContent = '';
  updatePairSlots();
  pairCard.hidden = false;
  pairCode.focus();
}

/** Shows the page: paired already from the QR code or an earlier visit, else the pairing code. */
export function start(): void {
  setStaticMessages();
  onTokenRejected(showPairing);
  onTokenReplaced(showSetup);
  if (setupToken()) {
    showSetup();
  } else {
    showPairing();
  }
  setInterval(() => {
    if (!setupCard.hidden) void refreshSetupState();
  }, 5000);
}
