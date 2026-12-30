# Gitea GitHub Theme — Firefox Add-on

A Manifest V3 Firefox browser extension that brings the full suite of [`lutinglt/gitea-github-theme`](https://github.com/lutinglt/gitea-github-theme) styles—plus hot-swappable custom 3rd-party Gitea themes and a full personalization dashboard—directly to **`gitea.com`** and your own **self-hosted Gitea / Forgejo instances**.

> **Upstream-friendly fork:** The original TypeScript / Vite / Vanilla-Extract theme compiler in `src/` stays intact so future upstream Gitea theme updates can be merged cleanly. All Firefox add-on code lives inside [`extension/`](./extension).
> See [`docs/README.md`](./docs/README.md) for the original server-side Gitea theme documentation.

---

## Features

- **24 Built-in Concrete Themes + 9 Auto Presets (30+ Variants):**
  - **GitHub Default** (`Light`, `Dark`, `Soft Dark`, `Auto`)
  - **High Contrast** (`Light`, `Dark`, `Soft Dark`, `Auto`)
  - **Colorblind & Tritanopia** (standard + high contrast, `Light`, `Dark`, `Auto`)
  - **GitHub Pink** (`Light`, `Dark`, `Soft Dark`, `Auto`)
  - **Gitea Classic** (`Light`, `Dark`, `Arc Green`, `Auto`)
  - **Catppuccin** (`Latte`, `Frappé`, `Macchiato`, `Mocha`, `Auto`)
- **Zero-FOUC Instant Hot-Swapping:**
  - Non-destructively disables Gitea's native `<link rel="stylesheet" href*="theme-">` starting at `document_start` with a synchronous paint cache to eliminate flashing during navigation.
  - Switching themes, toggling Auto Light/Dark, or dragging sliders updates **all open Gitea tabs live without reloading**.
  - Disabling the add-on restores Gitea's original theme cleanly.
- **Toolbar Popup and Add-on Dashboard**
  - **Themes Gallery:** Visual 4-color swatch previews, series filters, search, and free **Auto Light + Dark pairing** (mix any bundled or custom imported themes).
  - **3rd-Party Gitea Theme Importer:** Import external Gitea `.css` themes via **Multi-File Drag & Drop**, **Raw CSS Paste**, or **URL Import** (refreshable in **Updates**). Automatically reads `gitea-theme-meta-info`, infers Light/Dark scheme, extracts preview swatches, resolves sibling `@import`s in multi-file batches, and warns on unresolved `@import`s.
  - **Personalization & Layout:** All 8 upstream `--custom-*` layout sliders (branch/clone/user menu widths & explore/user/org column counts) with presets, plus **universal overrides** that work across both bundled and imported themes: custom Accent/Primary color (with full computed Gitea tonal & alpha ramp), border radius, UI & code fonts (`--fonts-override` / `--fonts-monospace`), and a Custom CSS snippet editor.
  - **Gitea Instances (Custom Domains):** Active on `https://gitea.com/*` out of the box. Add any self-hosted Gitea / Forgejo instance using Firefox's privacy-friendly **optional host permissions**, with per-site enable toggles and per-site theme overrides.
  - **Updates:** Check for signed add-on releases and refresh linked theme sources independently.
  - **Backup & Restore:** Export and import your complete configuration and imported themes as JSON.
- **Privacy First (AMO-Compliant):**
  - Zero analytics, zero telemetry, zero remote script execution (`data_collection_permissions: { required: ["none"] }`).
  - All themes (including URL-imported themes) are stored and injected locally from `browser.storage.local`.

---

## Requirements

- **Firefox Desktop >= 140** (including Firefox ESR 140+)

---

## Installation

### Option 1: Install a Packaged `.xpi`
1. Download the latest `gitea-github-theme-firefox-*.xpi` from the [GitHub Releases](https://github.com/mellnDE/gitea-github-theme-firefox/releases) page (or CI build artifacts).
2. In Firefox, open `about:addons`, click the gear icon, and choose **Install Add-on From File…** (note: unsigned `.xpi` files require Firefox Developer Edition, Nightly, or temporary loading via `about:debugging`).

### Option 2: Load Locally for Development (`about:debugging`)
1. Build the add-on from source (see [Building from Source](#building-from-source)).
2. Open Firefox and navigate to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `extension/dist/manifest.json`.
4. Open [`https://gitea.com`](https://gitea.com) and click the **Gitea GitHub Theme** icon in your toolbar.

### Experimental theme for Gitea 29

If the bundled GitHub theme causes layout issues after upgrading to Gitea 29, enable **Experimental Gitea 29 theme** under **Add-on Dashboard → Themes Gallery**. This temporary switch applies to bundled GitHub variants on enabled instances. It keeps your selected light and dark palettes and uses the upstream GitHub layout adapted for Gitea 29. Turn the switch off to return to the standard bundled theme.

### Signed Releases (Mozilla AMO)
Standard Release Firefox requires add-ons to be cryptographically signed by Mozilla. To sign an unlisted `.xpi` locally or automatically in [`.github/workflows/addon-release.yml`](./.github/workflows/addon-release.yml):
1. Generate API credentials at [addons.mozilla.org/developers/addon/api/key](https://addons.mozilla.org/developers/addon/api/key/).
2. Add them as GitHub Actions repository secrets named `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` (or export them locally and run `npm --prefix extension run sign`).
3. Release workflows will automatically upload a Mozilla-verified `gitea-github-theme-firefox-*-signed.xpi` that installs permanently in Release Firefox.

---

## Updating from GitHub

Install a signed XPI from [GitHub Releases](https://github.com/mellnDE/gitea-github-theme-firefox/releases) once to enable the update feed. Firefox checks the feed according to your add-on update settings. Open **Add-on Dashboard → Updates** to check for newer signed GitHub releases and open the release assets. To install the update manually, select its signed XPI on GitHub and confirm the installation in Firefox.

---

### Linked theme sources

In **Add-on Dashboard → Updates**, enter the URL of a public GitHub repository and the path of a concrete light or dark CSS file. The add-on imports the file from the latest published stable release tag, including relative CSS imports from that tag. Select **Update from GitHub** to check for a new release and update the linked theme. The theme keeps its identity so active selections and light/dark pairings keep working.

For [lsd-techno/gitea-theme](https://github.com/lsd-techno/gitea-theme), enter `theme-arc-green-updated.css` for the dark theme. Link additional repositories or CSS files the same way. The repository must publish a release with the CSS committed at its tag. Themes already imported from raw URLs can be refreshed from the same **Updates** page.

## Opening a Repository in GitGud

Install a [GitGud Canary build](https://github.com/mellnDE/gitgud/releases) that supports repository import links. On a Gitea repository page, choose **Code → Open with GitGud** and allow Firefox to open the desktop app. On Linux, launch GitGud once after installation to register the link.

Review the destination and remote URLs, then choose **Clone & Track**. GitGud defaults to HTTPS for cloning and fetching and SSH for pushing when Gitea advertises both URLs. If Gitea only advertises one transport, GitGud uses it for both. Access to private repositories uses the credentials configured for your local Git installation.

---

## Importing 3rd-Party Gitea Themes

Most Gitea themes follow a standard CSS structure: they define CSS custom properties on `:root` (`--color-primary`, `--color-body`, `--color-text`, `--chroma-*`, `--codeMirror-*`, `--is-dark-theme`) and optionally declare metadata in `gitea-theme-meta-info`:

```css
gitea-theme-meta-info {
  --theme-display-name: "My Custom Theme";
  --theme-color-scheme: "dark";
}
```

In the add-on Dashboard under **Import Themes**, you can:
1. **Drag & Drop one or multiple `.css` files** (e.g., from [`catppuccin/gitea`](https://github.com/catppuccin/gitea) or other Gitea theme releases). If you drop a Light file, a Dark file, and an `auto` wrapper together, the importer automatically pairs them!
2. **Paste raw CSS** directly into the paste editor.
3. **Import from a raw HTTPS URL** (such as a `raw.githubusercontent.com` CSS link) — the CSS is fetched once and stored locally, with a manual **Refresh URL** button in **Updates**.

> **Notes on Gitea Theme Compatibility:**
> - **Relative `@import`:** Standalone CSS files work immediately. If an imported theme uses relative `@import "./other.css"`, drop the files together in the multi-file uploader or link a concrete CSS file under **Updates** to resolve imports from the same GitHub release. External remote `@import url(https://...)` rules are stripped during import for offline reliability and security.
> - **Server-side Go templates (`.tmpl`):** Optional `.tmpl` server templates shipped by some Gitea themes modify server-rendered HTML and cannot be replaced by a CSS-only browser extension. All CSS styling works standalone.

---

## Building from Source

### Prerequisites
- [Bun](https://bun.sh/) (used to compile the upstream Gitea themes)
- [Node.js](https://nodejs.org/) `>= 22` & `npm` (used for the Firefox extension build, tests, and `web-ext`)

### Commands

```bash
# 1. Clone the repository
git clone https://github.com/mellnDE/gitea-github-theme-firefox.git
cd gitea-github-theme-firefox

# 2. Install & build upstream Gitea themes into ./dist/
bun install
bun run build

# 3. Install Firefox add-on dependencies
npm --prefix extension install

# 4. Build the unpacked Firefox extension into ./extension/dist/
npm --prefix extension run build

# 5. Run unit & DOM integration tests
npm --prefix extension run test

# 6. Run TypeScript strict typecheck & Mozilla web-ext lint
npm --prefix extension run lint

# 7. Package .xpi and .zip artifacts into ./extension/artifacts/
npm --prefix extension run pack
```

---

## Syncing Upstream Theme Updates

Because the upstream theme compiler remains untouched, pulling updates from `lutinglt/gitea-github-theme` for newer Gitea versions is straightforward:

```bash
git remote add upstream https://github.com/lutinglt/gitea-github-theme.git
git fetch upstream
git merge upstream/main

# Rebuild upstream themes and re-bundle the Firefox extension
bun install && bun run build
npm --prefix extension run build
npm --prefix extension run test
npm --prefix extension run lint
```

---

## Project Structure

```text
.
├── src/                      # Upstream lutinglt/gitea-github-theme compiler (intact)
├── assets/                   # Upstream Primer & Gitea base palettes (intact)
├── docs/                     # Upstream documentation (intact)
├── extension/                # Firefox Manifest V3 Add-on
│   ├── manifest.json         # MV3 manifest (Firefox >= 140, AMO data_collection_permissions)
│   ├── package.json          # Isolated extension build/test/lint/pack scripts
│   ├── scripts/              # Theme catalog compiler, esbuild bundler, web-ext packager
│   ├── public/icons/         # Vector SVG source & 48/96/128px PNG icons
│   ├── src/
│   │   ├── background.ts     # Dynamic custom-domain content script registration
│   │   ├── content.ts        # Zero-FOUC document_start injector & live hot-swapper
│   │   ├── shared/           # Storage schema, theme parser, override CSS generator, DOM engine
│   │   ├── popup/            # Compact toolbar popup UI
│   │   └── options/          # Add-on Dashboard UI
│   └── tests/                # Vitest + jsdom test suite
├── .github/workflows/
│   ├── addon-ci.yml          # Automated build, tests, web-ext lint & .xpi artifacts
│   └── addon-release.yml     # Tagged release publisher (addon-v*)
├── LICENSE                   # Apache License 2.0
├── NOTICE                    # Upstream & fork attribution notices
└── README.md                 # This file
```

---

## License & Attribution

This project is licensed under the **Apache License, Version 2.0** — see [`LICENSE`](./LICENSE) and [`NOTICE`](./NOTICE).

- Anyone is free to use, modify, fork, and redistribute this project under the terms of the Apache-2.0 license.
- Built on top of [`lutinglt/gitea-github-theme`](https://github.com/lutinglt/gitea-github-theme) (Copyright 2024–2026 `lutinglt`, Apache License 2.0), which itself builds upon [Gitea](https://github.com/go-gitea/gitea) and [gitea-theme](https://github.com/lsd-techno/gitea-theme).
