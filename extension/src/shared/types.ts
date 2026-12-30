// SPDX-License-Identifier: Apache-2.0
// Shared TypeScript data models for themes, settings, sites, backups, and parser results.

export type ColorScheme = "light" | "dark"
export type ThemeMode = "auto" | "single"

export interface ThemeSwatches {
  body: string
  surface: string
  nav: string
  primary: string
  text: string
}

export interface ThemeSeriesInfo {
  id: string
  label: string
}

export interface BundledThemeMeta {
  id: string
  name: string
  series: string
  colorScheme: ColorScheme
  colorblindType?: string
  file: string
  experimentalFile?: string
  swatches: ThemeSwatches
}

export interface AutoThemePreset {
  id: string
  name: string
  series: string
  lightThemeId: string
  darkThemeId: string
  colorblindType?: string
}

export interface BundledThemeManifest {
  upstreamVersion: string
  generatedAt: string
  series: ThemeSeriesInfo[]
  themes: BundledThemeMeta[]
  autoPresets: AutoThemePreset[]
}

export interface GitHubThemeSource {
  repository: string
  path: string
  tag: string
}

export interface CustomTheme {
  id: string
  name: string
  colorScheme: ColorScheme
  css: string
  swatches: ThemeSwatches
  sourceUrl?: string
  githubSource?: GitHubThemeSource
  importedAt: string
  updatedAt?: string
  warnings: string[]
}

export interface LayoutSettings {
  branchMenuWidth: number | null
  cloneMenuWidth: number | null
  userMenuWidth: number | null
  exploreRepolistColumns: number | null
  exploreUserlistColumns: number | null
  userRepolistColumns: number | null
  orgRepolistColumns: number | null
  orgUserlistColumns: number | null
}

export interface StyleOverrides {
  accentEnabled: boolean
  accentColor: string
  borderRadiusEnabled: boolean
  borderRadiusPx: number
  uiFont: string
  codeFont: string
  customCss: string
}

export interface SiteRule {
  hostname: string
  origin: string
  builtIn: boolean
  enabled: boolean
  overrideTheme: boolean
  mode?: ThemeMode
  activeThemeId?: string
  autoLightThemeId?: string
  autoDarkThemeId?: string
}

export interface ExtensionState {
  schemaVersion: 1
  enabled: boolean
  experimentalGithubTheme: boolean
  mode: ThemeMode
  activeThemeId: string
  autoLightThemeId: string
  autoDarkThemeId: string
  layout: LayoutSettings
  overrides: StyleOverrides
  customThemes: Record<string, CustomTheme>
  sites: Record<string, SiteRule>
}

export interface EffectiveThemeResolution {
  active: boolean
  themeId: string
  source: "bundled" | "custom"
  mode: ThemeMode
  siteHostname: string
  reason?: string
}

export interface ParsedThemeResult {
  name: string
  colorScheme: ColorScheme
  isAutoWrapper: boolean
  autoImports: {
    light?: string
    dark?: string
  }
  relativeImports: string[]
  css: string
  swatches: ThemeSwatches
  warnings: string[]
}

export interface MultiFileAutoPair {
  name: string
  lightThemeId: string
  darkThemeId: string
}

export interface MultiFileImportResult {
  themes: CustomTheme[]
  autoPairs: MultiFileAutoPair[]
  warnings: string[]
}

export interface BackupPayload {
  format: "gitea-github-theme-firefox-backup"
  schemaVersion: 1
  exportedAt: string
  state: ExtensionState
}

export interface RuntimeMessage {
  type: "sync-domains" | "inject-tab"
  tabId?: number
}
