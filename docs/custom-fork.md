# IPTV Player Custom — fork documentation

This repository is a private fork of
[lennylxx/webos-iptv-player](https://github.com/lennylxx/webos-iptv-player)
at v1.20.0 (upstream commit `668aef9`), licensed under Apache-2.0
(see `LICENSE`). It is installed side-by-side with the stock player
under its own app id, `com.ash.iptvplayer`, on a rooted LG OLED55C26LD
(webOS 10.3.1-3006, software 33.31.68, updated by manual USB flash from
23.25.55/webOS 24; root and Homebrew persistence survived the update).
Stock and custom installs keep
separate storage; either can be removed without affecting the other.

## Why this fork exists

The stock player is fast and polished, and the owner uses it daily.
Two gaps motivated the fork:

1. **Movies/Series category management.** Live TV already had an
   include/exclude category filter, but Movies and Series loaded
   every provider category — including large unwanted groups
   (for example Arabic series) — into rails, the sidebar, search,
   and the on-TV catalog cache.
2. **Managing categories and settings is fiddly with a remote.**
   The bundled LAN setup page (port 16888) already carried account
   setup to the TV, but had no category controls and none of the
   scalar app settings.

Alternatives considered and rejected: TiviBro (works, but slow alpha
software), Kodi on webOS (missing binary dependencies), extending
Glasshouse with VOD (large, risk to a working sports lineup), and
building a player from scratch (weeks of work the forks already do).

## What changed vs upstream

### App identity (side-by-side trial)

- App id `com.lennylxx.iptv` → `com.ash.iptvplayer`; bundled service
  `com.ash.iptvplayer.service`; display title “IPTV Player Custom”.
- Build/test scripts that defaulted to the upstream id updated to
  match. Upstream attribution and the Apache-2.0 license are kept.

### Movies/Series category filters

- Each Xtream account gains `vodCategories` and `seriesCategories`
  filters with the same semantics as the existing Live filter:
  `include` keeps only the listed ids (new provider categories stay
  out), `exclude` drops the listed ids (new categories are kept).
- The Live picker is generalized to three kinds (Live/Movies/Series):
  searchable virtualized list, Green = select all, Red = select none,
  “show new categories automatically” toggle, New section with
  badges. Movies/Series rows show no counts (fetching counts would
  require loading every category, defeating the point).
- Filtering happens in the catalog loaders, so excluded categories
  are never fetched item-by-item during whole-catalog sync and never
  enter search. The categories cache always stores the raw list;
  filtering is applied on read and where whole-catalog loaders
  derive category ids.
- A **Manage categories** button on the Movies/Series browse sort
  row jumps to Settings and opens the right picker. Account cards in
  Settings gain **Movies categories** and **Series categories**
  buttons next to **Live categories**.
- Changing a filter goes through the same save/reload path as Live
  (the settings signature includes the new filters, so the catalog
  cache is busted on save). An empty app-settings patch still gets
  acknowledged — a regression test covers this.

### Live category prefix rule

- When an Xtream account has no manual Live filter, `PlaylistService`
  derives the Live include filter each refresh from the category names
  starting with one of `CONFIG.XTREAM.LIVE_CATEGORY_PREFIXES`
  (`src/config.ts`). A stored manual Live filter overrides the rule.
- The rule applies only when at least one panel category uses the
  prefixes; a panel with a different naming scheme loads unfiltered
  instead of empty. New matching categories appear automatically and
  do not raise the review badge/toast. Movies/Series are unaffected.
- The config order doubles as the group display priority: when the
  prefix rule is active, loaded channels are stable-sorted by that
  rank (provider order preserved within a prefix and group), so the
  sidebar and Guide list those groups first. A user-customised group
  order still ranks ahead of it. The sorted order is what gets cached;
  a still-fresh cache written before a sort existed keeps its old
  order until the next network refresh or **Refresh All Data**.

### Held Up/Down scrolling

- Holding Up/Down in the Live channel list, the sidebar's channel and
  group panes, and favorite management accelerates autorepeat steps
  from 1 row to 3, then 6, then 12 as the held burst runs longer.
- A burst continues only while same-direction repeats arrive within
  250 ms, so deliberate single taps and CH+/CH- still move one row.
  Accelerated virtual-list moves clamp at the ends instead of
  overshooting into the footer or tab bar.

### Black & White theme

- New built-in theme `black-white`: pure-black backgrounds at every
  elevation, white text/focus accent, grey accent-dim for filled
  controls (white-on-white would be unreadable), stock semantic
  danger/success/warning colors kept.
- It is the fork default for fresh installs. All upstream themes and
  the custom-theme editor (up to 3 custom themes, full seed editing)
  are unchanged.

### LAN dashboard (port 16888) controls

The bundled service’s phone/setup page now also exposes:

- **Load categories** on the Xtream form: the page sends
  server/username/password to a new service endpoint
  (`POST /setup-xtream-categories`, pairing-token gated); the TV-side
  helper fetches `get_live_categories`, `get_vod_categories`, and
  `get_series_categories` from the provider and returns id+name
  lists. Checkbox sections (initial state from the account’s saved
  filter when server+username match) submit exclude lists. Existing
  accounts are updated with a categories-only action — no account
  is duplicated and no password is stored by the page.
- **App settings** section: theme (built-ins + custom, with a
  custom-theme seed editor), locale, overlay style, text size,
  animation mode, guide layout, time zone, EPG time corrections,
  autoplay, live preview, channel cycle, video quality, header
  playback, reconnect attempts, OSD timeouts, refresh intervals,
  and AI toggles/caps. Changes apply live; locale changes reload.

### Deliberately not implemented

- Full channel editor, parental-control management, and destructive
  data actions on the web page were scoped, approved, then skipped
  by the owner. Parental PIN entry and cache-clear/app-reset stay
  TV-only by design.
- Known cosmetic gaps: Movies/Series “N new” badges/counts in
  Settings stay at zero (no counts are maintained for those kinds);
  the Manage-categories shortcut returns to Live when Settings
  closes (inherited behaviour); cancelling Settings after picking
  categories discards the pending filter but the reviewed snapshot
  has already advanced (also inherited from upstream Live).

## Using it

1. Launch **IPTV Player Custom** from Glasshouse Home or the LG
   Home apps row. First launch starts in Black & White.
2. Add your Xtream account via Settings (Blue button) — the QR
   phone-setup path is easiest. Server must be `http://host:port`.
3. Pair the LAN page from a computer/browser on the same Wi-Fi:
   open `http://192.168.0.106:16888/`, enter the pairing code shown
   by the app, and bookmark the resulting token URL. Keep the TV
   app open/foregrounded while saving from the page — it only
   consumes actions while running, and the page times out otherwise.
4. Categories: use the Xtream form’s button (labelled “Add
   account”; with a matching server+username it sends a
   categories-only update). **Save app settings does not save
   categories.** After Done in a picker, still press **Save
   Changes** in TV Settings to persist.
5. One stream at a time: most Xtream accounts allow a single
   concurrent stream across all players/devices. Close other
   players (and wait a minute for provider-side zombies) before
   testing another.
6. VPN note: this provider refuses streams from VPN exit IPs. The
   TV has no VPN and works direct on the home connection; on a Mac,
   the same account works with the VPN off (or IPTVMac split-tunnel
   excluded).

## Architecture map

- `src/` — TV app (vanilla TypeScript, esbuild chrome53 target).
  `components/catalog-view.ts` + `movies.ts`/`series.ts` browse;
  `components/live-category-picker.ts` is the generalized picker;
  `services/xtream-catalog.ts` owns catalog loading/caching;
  `services/setup-client.ts` publishes setup state and applies
  phone actions.
- `bundled-service/` — Node 0.12.2 Luna+HTTP service, ES5 only.
  `src/lan/server.ts` routes; `src/setup/actions.ts` validates
  setup actions; `src/setup/state.ts` validates published state;
  `src/setup/xtream-categories.ts` is the provider lookup.
- `shared/` — wire contracts (`setup.ts`, `routes.ts`, locales)
  shared by app, service, and phone page. Import from here; never
  redeclare a wire type.

Data flow for a web change: phone page → service action queue →
Luna `serviceEvents` broadcast → TV app `SetupClient` applies →
state republished → page confirms. The categories lookup is the
exception: phone page → service → provider API → back to page.

## Build, test, install

```bash
npm install
npm run typecheck:all   # app + tests + service + benchmarks
npm run lint            # stylelint + eslint Chromium-53 gate
npm test                # 260 files / ~6,900 tests
npm run service:smoke   # bundled service on real Node 0.12.2
PATH="$PWD/.ares-cli/node_modules/.bin:$PATH" ./build.sh  # → .ipk
```

The `.ares-cli/` directory is a local (untracked) install of
`@webos-tools/cli` used only to package; the global install may not
be writable. Install/upgrade on the rooted TV over SSH:

```bash
scp com.ash.iptvplayer_1.20.0_all.ipk root@<tv>:/tmp/
# on the TV (root shell):
luna-send-pub -i luna://com.webos.appInstallService/dev/install \
  '{"id":"com.ares.defaultName","ipkUrl":"/tmp/com.ash.iptvplayer_1.20.0_all.ipk","subscribe":true}'
```

After installing, cold-restart the app (close it fully, then
relaunch); a plain relaunch keeps running the old bundle. Rollback
is reinstalling the archived stock IPK the same way.

## Security and privacy notes

- The LAN page is pairing-token gated and HTTP on the home LAN
  only. Never port-forward it. The token lives in the bookmark URL
  and in the service data dir on the TV (`mode 0600`).
- Passwords are never published in setup state; the categories
  lookup receives them only for that one provider request.
- Category names and settings values travel over the LAN page by
  design; provider category names are untrusted text and are only
  ever rendered via `textContent`/the `html` escaper.
- This fork adds no new outbound services. The TV-side categories
  lookup talks only to the provider the user entered.

## Status

Built and verified on the target TV (OLED55C26LD, webOS 10.3.1-3006):
live/movie/series playback, category exclusion end-to-end from the
LAN page, settings changes applying live, persistence across app
restarts and TV reboots. Upstream sync is manual: cherry-pick or
rebase the fork delta (rename + filters + theme + LAN dashboard)
onto new upstream releases when desired.

## Related TV setup outside this fork

Glasshouse Home runs from a local clone with deployed-only patches
(see the clone's `LOCAL-PATCHES.md`). Its wallpaper choice is a
50-picture shuffle collection of Wallhaven nature images rotating
every 5 minutes; the images are pulled, cropped, and resized on the
Mac and uploaded over Glasshouse's LAN API, so the TV makes no
external wallpaper requests. The fetch script, provenance list, and
refresh runbook live in `~/Desktop/lg-oled/wallpapers/`.
