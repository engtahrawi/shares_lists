# Android apps

This repository holds two Android apps:

- **SaveMind** (`savemind/`): AI-assisted link capture and organization, built to the SaveMind PRD v1.0.
- **Welcome Abdallah** (`app/`): the original personal link collector.

## SaveMind

Save links from any app, then let Claude brief, tag and file them.

- **Share capture**: in any app (YouTube, LinkedIn, WhatsApp, Chrome, X, ...) tap **Share** and choose
  **SaveMind**. The link is saved immediately, a small sheet confirms it (with an optional note), and you
  return to the app you were in. Links already saved are flagged, with **View existing** or **Save copy**.
- **Add Link**: paste or type a URL, add optional context, and tap **Save & Analyze**.
- **Background analysis**: SaveMind fetches the public page from the phone (bounded size and time, no
  access to local network addresses, oEmbed for YouTube, TikTok, X and Vimeo), then asks Claude for a
  title, a 1 to 3 sentence brief, content type, topic, tags, a collection suggestion and one recommended
  action. Output is validated against a JSON schema. Each link shows its source level: **Full source**,
  **Partial source** (metadata or shared text only) or **Unavailable** (no content claims are made).
- **Smart Inbox**: review each brief, then **Accept** an existing collection, **Create & save** a suggested
  new collection (never created without approval), **Move**, **Edit** or **Keep in Inbox**.
- **Deadlines**: Claude reads the closing date of an opportunity from the page or the shared text (never
  guessing one). It shows as its own block on the link, color-coded by how close it is, and the nearest three
  appear under **Upcoming deadlines** on Home. You can set, correct or remove a deadline (yours is never
  overwritten) and get a reminder notification 3 days or 1 week before.
- **Planner** (its own tab): every open opportunity in the order to work on it. Claude estimates the days of
  work and lists the preparation steps; *Start by* = deadline minus the estimate minus one buffer day, and the
  list is grouped into Start today, This week, Later and Missed. A warning appears when the work due by a date
  exceeds the days left. On each opportunity a collapsible **Your plan** section holds the estimate (editable)
  and a checklist of steps. Home shows the first three under **Up next**; Search moved to the top of Home.
- **Countries**: Claude labels opportunities, events and courses with the countries where they take place
  (ISO codes, or Online / anywhere). The Collections tab switches between Collections and Countries; each
  country lists its opportunities by deadline with an Open / All filter. Tap the country label on a link to
  change it (your choice is never overwritten). Opportunities saved earlier can be analyzed again in one tap.
- **Reference links**: add up to 5 pages (official call, guidelines, FAQ) to an opportunity in its collapsible
  Reference links section. Claude reads them with the saved link and updates the brief, deadline, country and
  plan; each link shows whether it was read or needs a login.
- **Home** shows only collections that hold links; empty ones stay in the Collections tab.
- **Collections**, **Favorites**, **Archive**, **Search** (title, brief, tags, URL, collection, notes;
  Arabic-aware) with source and status filters, **Retry** and **Add context** for failed analyses.
- **Settings**: Claude API key (encrypted with the Android Keystore), model choice (Claude Opus 5.5 by
  default, Sonnet 5.5 or Haiku 5.5), brief language (match source, English or Arabic), optional auto-filing
  of strong matches, usage and estimated cost, JSON backup export and import, delete all data.

### SaveMind for Mac and sync (`desktop/`, `supabase/`)

- **Mac app** (`desktop/`): an Electron app that runs the same interface as Android (shared from
  `savemind/src/main/assets/web`) in a three-column layout: sidebar, list, and the selected link beside it.
  Its Node backend (`desktop/backend/`) mirrors the Android logic: storage, page extraction, Claude analysis,
  deadline reminders (macOS notifications) and sync. Add links with **Add link** (⌘N), by dropping a link on
  the window, or from the clipboard offer. Search with ⌘K.
- **Sync**: sign in with the same email on Android and Mac (**Settings > Account & sync**). Links,
  collections, deadlines, plans and notes sync through Supabase; the latest edit wins, each device keeps
  working offline, and the Claude API key never leaves the device. A link is analyzed only by the device
  that saved it, so nothing is paid for twice.
- **One-time server setup**: in the Supabase dashboard open **SQL Editor**, paste `supabase/schema.sql` and
  run it. It creates the `items` table, Row Level Security so each account sees only its own rows, and the
  `push_items` function.
- **Building the Mac app**: `cd desktop && npm install && ./scripts/build-mac.sh` produces
  `dist/SaveMind-<version>-mac-arm64.zip` (Apple Silicon) and `-mac-x64.zip` (Intel). Tests:
  `npm test` (sync through a stand-in server, validation, extraction).
- **Installing on the Mac** (the app is not signed by an Apple developer account): unzip, move
  **SaveMind.app** to Applications, then run once in Terminal:
  `xattr -cr /Applications/SaveMind.app && codesign --force --deep --sign - /Applications/SaveMind.app`.

### Connecting Claude

SaveMind calls the Claude API directly from the phone with your own key. Create a key at
[console.anthropic.com](https://console.anthropic.com/settings/keys), then paste it in **Settings > Claude**
and tap **Test**. Links are always saved, even without a key or connection; analysis starts as soon as a
key and network are available, and retries automatically with backoff.

### Privacy

Links, notes and collections are stored only on the phone (app backup is disabled). For analysis, the
extracted page text, page details, text you shared or wrote, and your collection names are sent to
Anthropic's Claude API. Nothing is sent anywhere else.

### Differences from the PRD architecture

The PRD recommends a backend (FastAPI, PostgreSQL/Supabase, a worker queue) that calls Claude and handles
sign-in. This build is a single-user, on-device MVP: SQLite replaces the server database, an on-device job
queue replaces the worker, and the user's own key replaces the server-side secret. Accounts (FR-14),
iOS, reminders and semantic search are not included.

### Building SaveMind

- **GitHub Actions** builds `SaveMind.apk` next to `WelcomeAbdallah.apk` on every push and publishes both
  under **Releases** when the signing secrets below are set.
- **Locally with Gradle**: `gradle :savemind:assembleDebug`.
- **Without Gradle or the SDK manager**: `savemind/build-offline.sh` builds a signed APK with the Debian
  `aapt`, `dalvik-exchange`, `zipalign` and `apksigner` packages and an API 34 `android.jar`.

### Web dashboard

`docs/` holds the web version, served by GitHub Pages at https://engtahrawi.github.io/shares_lists/
(Settings, Pages, Deploy from a branch, this branch, folder `/docs`). Anyone with a SaveMind account signs in
with the same email and password as in the apps and sees only their own links.

- It shows a dashboard (open opportunities, deadlines on a 5-week calendar, workload by week against 5 working
  days, opportunities by country, what to start next) plus the Inbox, Planner, Collections, Countries and
  each opportunity, all editable. Edits sync to the phone and Mac within seconds.
- Saving and analyzing new links stays in the Android and Mac apps; the web never needs a Claude API key.
- It is the shared interface plus the Mac backend (`desktop/backend`) bundled for the browser, storing its
  copy in `localStorage` and syncing straight with Supabase. Signing out removes the browser's copy.
- Rebuild after changing the interface or backend: `node webapp/build.js`, then commit `docs/`.

## Daily Bags (حقائب اليوم)

A standalone web app (`docs/bags/`) for planning each day around prayer times instead of hours. Every day has
five bags: after Fajr, during work, after lunch, after Maghrib and after Isha. Each bag holds the tasks for that
part of the day, from work files to a repair at home.

- **Today**: the five bags in order, the current one marked "now". Tick a task when it is done; tap it to rename,
  categorize, move it to another bag or day, change its order inside the bag, or delete it (with undo). Arrows
  move to other days.
- **What's on my mind** (ما في راسي): a quick capture list. Tasks wait there without a bag until you place them.
- **My tasks** (مهامي): every open task, filtered by category (incubator, consulting, PhD, home, personal), with
  its bag and when it was last moved. Completed tasks can be shown and reopened.
- **Carry over**: tasks left unfinished on earlier days are offered each morning: keep the same bag, pick
  another, send back to the list, or mark done.
- **Times**: Fajr, Maghrib and Isha are computed on the device for Gaza (Egyptian General Authority angles,
  approximate). Work start and lunch time are set in Settings.
- **Data** stays in the browser's storage on that device only. Settings has backup download and restore.
- **Install**: open `https://engtahrawi.github.io/shares_lists/bags/` (once this folder is on the branch that
  GitHub Pages serves) and choose *Add to Home screen* on Android or *Add to Dock* in Safari on the Mac. It then
  opens like an app and works offline.
- **Android app** (`bags/`): `DailyBags.apk` shows the same interface in a full-screen WebView. Gradle copies
  `docs/bags` into the APK's assets at build time, so the two never drift apart. Backups are saved and restored
  through Android's file picker. Build locally with `gradle :bags:assembleDebug`.
- Plain HTML, CSS and JavaScript, no build step. Logic tests: `node --test tests/bags/core.test.js`.

## Welcome Abdallah

A personal Android app for collecting links:

- **Welcome screen** showing "Welcome Abdallah" for a moment on launch (tap to skip).
- **My Links home screen**, one page listing every link shared into the app, newest first,
  with search. Tap a link to open it; long-press to share, copy, or delete it.
- **Save to Links share target**: in any app (Chrome, YouTube, WhatsApp, X, ...) tap
  **Share** and choose **Save to Links**. The link is saved and you stay in the app you were using.
  Sharing the same link again moves it back to the top.

## Getting the APKs

Every push runs the **Build APK** GitHub Actions workflow, which builds release APKs signed
with the permanent key and publishes `WelcomeAbdallah.apk`, `SaveMind.apk` and `DailyBags.apk` under this repository's
**Releases**. Without the signing secrets it builds debug APKs and attaches them to the run as the `debug-apks` artifact.
Because every build uses the same key and a higher version number, new versions install
directly over the old one and keep your saved links.

## Release signing

The keystore is never committed (this repository is public). The workflow reads it from these
repository secrets (**Settings > Secrets and variables > Actions > New repository secret**):

| Secret | Value |
| --- | --- |
| `RELEASE_KEYSTORE_BASE64` | The keystore file, base64 encoded |
| `RELEASE_KEYSTORE_PASSWORD` | Keystore password |
| `RELEASE_KEY_ALIAS` | `welcome` |
| `RELEASE_KEY_PASSWORD` | Key password (same as the keystore password) |

Without these secrets the workflow only runs a debug check build and publishes nothing.

Keep a private backup of the keystore and its password. If it is lost, future versions cannot
be installed over the existing app; it would have to be uninstalled first, which deletes saved links.

## Installing on a phone

1. Open the latest release on the phone and download `SaveMind.apk` (or `WelcomeAbdallah.apk`).
2. Open the downloaded file and allow "Install unknown apps" for your browser or file manager when prompted.
3. Tap **Install**, then open the app from the app drawer.

Requires Android 7.0 (API 24) or newer.
