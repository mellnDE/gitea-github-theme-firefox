// SPDX-License-Identifier: Apache-2.0
// Storage schema, defaults, per-site theme resolution, domain validation, and JSON backup helpers.

import type {
  BackupPayload,
  CustomTheme,
  EffectiveThemeResolution,
  ExtensionState,
  LayoutSettings,
  SiteRule,
  StyleOverrides,
  ThemeMode,
} from "./types"
import { getBrowser } from "./webext"

export const STORAGE_KEY = "ggt_state_v1"
export const DEFAULT_LIGHT_THEME_ID = "theme-github-light"
export const DEFAULT_DARK_THEME_ID = "theme-github-dark"
export const MAX_THEME_CSS_BYTES = 2 * 1024 * 1024 // 2 MB

export const DEFAULT_LAYOUT: LayoutSettings = {
  branchMenuWidth: null,
  cloneMenuWidth: null,
  userMenuWidth: null,
  exploreRepolistColumns: null,
  exploreUserlistColumns: null,
  userRepolistColumns: null,
  orgRepolistColumns: null,
  orgUserlistColumns: null,
}

export const DEFAULT_OVERRIDES: StyleOverrides = {
  accentEnabled: false,
  accentColor: "#4493f8",
  borderRadiusEnabled: false,
  borderRadiusPx: 6,
  uiFont: "",
  codeFont: "",
  customCss: "",
}

export const BUILT_IN_SITE: SiteRule = {
  hostname: "gitea.com",
  origin: "https://gitea.com",
  builtIn: true,
  enabled: true,
  overrideTheme: false,
}

export function createDefaultState(): ExtensionState {
  return {
    schemaVersion: 1,
    enabled: true,
    experimentalGithubTheme: false,
    mode: "auto",
    activeThemeId: DEFAULT_DARK_THEME_ID,
    autoLightThemeId: DEFAULT_LIGHT_THEME_ID,
    autoDarkThemeId: DEFAULT_DARK_THEME_ID,
    layout: { ...DEFAULT_LAYOUT },
    overrides: { ...DEFAULT_OVERRIDES },
    customThemes: {},
    sites: {
      [BUILT_IN_SITE.hostname]: { ...BUILT_IN_SITE },
    },
  }
}

function asNumberOrNull(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null
  return Math.min(max, Math.max(min, Math.round(value)))
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function asMode(value: unknown, fallback: ThemeMode): ThemeMode {
  return value === "auto" || value === "single" ? value : fallback
}

function asHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback
  const trimmed = value.trim()
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback
}

export function normalizeInstanceOrigin(
  rawInput: string
): { hostname: string; origin: string; matchPattern: string } | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z]+:/i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`

  let parsed: URL
  try {
    parsed = new URL(withScheme)
  } catch {
    return null
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null
  }
  if (!parsed.hostname) return null

  const origin = parsed.origin
  const hostname = parsed.hostname.toLowerCase()
  return {
    hostname,
    origin,
    matchPattern: `${parsed.protocol}//${hostname}/*`,
  }
}

function sanitizeCustomTheme(id: string, raw: unknown): CustomTheme | null {
  const obj = asRecord(raw)
  const css = asString(obj.css)
  if (!css || css.length > MAX_THEME_CSS_BYTES) return null

  const scheme = obj.colorScheme === "light" || obj.colorScheme === "dark" ? obj.colorScheme : "dark"
  const rawSwatches = asRecord(obj.swatches)
  const fallbackBody = scheme === "dark" ? "#0d1117" : "#ffffff"
  const fallbackSurface = scheme === "dark" ? "#161b22" : "#f6f8fa"
  const fallbackNav = scheme === "dark" ? "#010409" : "#f6f8fa"
  const fallbackPrimary = scheme === "dark" ? "#4493f8" : "#0969da"
  const fallbackText = scheme === "dark" ? "#f0f6fc" : "#1f2328"

  const warnings = Array.isArray(obj.warnings)
    ? obj.warnings.filter((w): w is string => typeof w === "string")
    : []

  const sourceUrlRaw = typeof obj.sourceUrl === "string" ? obj.sourceUrl.trim() : ""
  const sourceUrl = /^https?:\/\//i.test(sourceUrlRaw) ? sourceUrlRaw : undefined

  const source = asRecord(obj.githubSource)
  const githubSource = typeof source.repository === "string" && typeof source.path === "string" &&
    typeof source.tag === "string" ? { repository: source.repository, path: source.path, tag: source.tag } : undefined

  return {
    id,
    name: asString(obj.name, id).trim() || id,
    colorScheme: scheme,
    css,
    swatches: {
      body: asString(rawSwatches.body, fallbackBody),
      surface: asString(rawSwatches.surface, fallbackSurface),
      nav: asString(rawSwatches.nav, fallbackNav),
      primary: asString(rawSwatches.primary, fallbackPrimary),
      text: asString(rawSwatches.text, fallbackText),
    },
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(githubSource ? { githubSource } : {}),
    importedAt: asString(obj.importedAt, new Date().toISOString()),
    ...(typeof obj.updatedAt === "string" ? { updatedAt: obj.updatedAt } : {}),
    warnings,
  }
}

function sanitizeSiteRule(key: string, raw: unknown): SiteRule | null {
  const obj = asRecord(raw)
  const normalized = normalizeInstanceOrigin(asString(obj.origin, key))
  if (!normalized) return null
  const isBuiltIn = normalized.hostname === BUILT_IN_SITE.hostname

  return {
    hostname: normalized.hostname,
    origin: isBuiltIn ? BUILT_IN_SITE.origin : normalized.origin,
    builtIn: isBuiltIn,
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : true,
    overrideTheme: typeof obj.overrideTheme === "boolean" ? obj.overrideTheme : false,
    ...(obj.mode === "auto" || obj.mode === "single" ? { mode: obj.mode } : {}),
    ...(typeof obj.activeThemeId === "string" && obj.activeThemeId ? { activeThemeId: obj.activeThemeId } : {}),
    ...(typeof obj.autoLightThemeId === "string" && obj.autoLightThemeId
      ? { autoLightThemeId: obj.autoLightThemeId }
      : {}),
    ...(typeof obj.autoDarkThemeId === "string" && obj.autoDarkThemeId
      ? { autoDarkThemeId: obj.autoDarkThemeId }
      : {}),
  }
}

export function mergeWithDefaults(raw: unknown): ExtensionState {
  const defaults = createDefaultState()
  const obj = asRecord(raw)
  const rawLayout = asRecord(obj.layout)
  const rawOverrides = asRecord(obj.overrides)
  const rawCustom = asRecord(obj.customThemes)
  const rawSites = asRecord(obj.sites)

  const customThemes: Record<string, CustomTheme> = {}
  for (const [id, value] of Object.entries(rawCustom)) {
    const clean = sanitizeCustomTheme(id, value)
    if (clean) customThemes[id] = clean
  }

  const sites: Record<string, SiteRule> = {
    [BUILT_IN_SITE.hostname]: { ...BUILT_IN_SITE },
  }
  for (const [key, value] of Object.entries(rawSites)) {
    const clean = sanitizeSiteRule(key, value)
    if (clean) sites[clean.hostname] = clean
  }

  return {
    schemaVersion: 1,
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : defaults.enabled,
    experimentalGithubTheme: obj.experimentalGithubTheme === true,
    mode: asMode(obj.mode, defaults.mode),
    activeThemeId: asString(obj.activeThemeId, defaults.activeThemeId) || defaults.activeThemeId,
    autoLightThemeId: asString(obj.autoLightThemeId, defaults.autoLightThemeId) || defaults.autoLightThemeId,
    autoDarkThemeId: asString(obj.autoDarkThemeId, defaults.autoDarkThemeId) || defaults.autoDarkThemeId,
    layout: {
      branchMenuWidth: asNumberOrNull(rawLayout.branchMenuWidth, 160, 800),
      cloneMenuWidth: asNumberOrNull(rawLayout.cloneMenuWidth, 120, 600),
      userMenuWidth: asNumberOrNull(rawLayout.userMenuWidth, 120, 480),
      exploreRepolistColumns: asNumberOrNull(rawLayout.exploreRepolistColumns, 1, 6),
      exploreUserlistColumns: asNumberOrNull(rawLayout.exploreUserlistColumns, 1, 6),
      userRepolistColumns: asNumberOrNull(rawLayout.userRepolistColumns, 1, 6),
      orgRepolistColumns: asNumberOrNull(rawLayout.orgRepolistColumns, 1, 6),
      orgUserlistColumns: asNumberOrNull(rawLayout.orgUserlistColumns, 1, 6),
    },
    overrides: {
      accentEnabled:
        typeof rawOverrides.accentEnabled === "boolean"
          ? rawOverrides.accentEnabled
          : defaults.overrides.accentEnabled,
      accentColor: asHexColor(rawOverrides.accentColor, defaults.overrides.accentColor),
      borderRadiusEnabled:
        typeof rawOverrides.borderRadiusEnabled === "boolean"
          ? rawOverrides.borderRadiusEnabled
          : defaults.overrides.borderRadiusEnabled,
      borderRadiusPx: asNumberOrNull(rawOverrides.borderRadiusPx, 0, 16) ?? defaults.overrides.borderRadiusPx,
      uiFont: asString(rawOverrides.uiFont, "").slice(0, 200),
      codeFont: asString(rawOverrides.codeFont, "").slice(0, 200),
      customCss: asString(rawOverrides.customCss, "").slice(0, 200_000),
    },
    customThemes,
    sites,
  }
}

export async function loadState(): Promise<ExtensionState> {
  const result = await getBrowser().storage.local.get(STORAGE_KEY)
  return mergeWithDefaults(result[STORAGE_KEY])
}

export async function saveState(state: ExtensionState): Promise<void> {
  await getBrowser().storage.local.set({ [STORAGE_KEY]: state })
}

export async function updateState(updater: (state: ExtensionState) => ExtensionState | void): Promise<ExtensionState> {
  const current = await loadState()
  const clone: ExtensionState = structuredClone(current)
  const next = updater(clone) ?? clone
  await saveState(next)
  return next
}

export function resolveEffectiveThemeForHost(
  state: ExtensionState,
  hostname: string,
  prefersDark: boolean,
  availableBundledIds: Set<string>
): EffectiveThemeResolution {
  const host = hostname.toLowerCase()
  const site = state.sites[host]

  if (!state.enabled) {
    return {
      active: false,
      themeId: "",
      source: "bundled",
      mode: state.mode,
      siteHostname: host,
      reason: "extension-disabled",
    }
  }

  if (site && !site.enabled) {
    return {
      active: false,
      themeId: "",
      source: "bundled",
      mode: site.overrideTheme && site.mode ? site.mode : state.mode,
      siteHostname: host,
      reason: "site-disabled",
    }
  }

  const useSiteOverride = Boolean(site && site.overrideTheme)
  const mode: ThemeMode = useSiteOverride && site?.mode ? site.mode : state.mode
  const candidateId =
    mode === "auto"
      ? prefersDark
        ? (useSiteOverride && site?.autoDarkThemeId) || state.autoDarkThemeId
        : (useSiteOverride && site?.autoLightThemeId) || state.autoLightThemeId
      : (useSiteOverride && site?.activeThemeId) || state.activeThemeId

  if (candidateId in state.customThemes) {
    return { active: true, themeId: candidateId, source: "custom", mode, siteHostname: host }
  }
  if (availableBundledIds.has(candidateId)) {
    return { active: true, themeId: candidateId, source: "bundled", mode, siteHostname: host }
  }

  const fallbackId = prefersDark ? DEFAULT_DARK_THEME_ID : DEFAULT_LIGHT_THEME_ID
  return {
    active: true,
    themeId: availableBundledIds.has(fallbackId) ? fallbackId : candidateId,
    source: "bundled",
    mode,
    siteHostname: host,
    reason: "fallback-missing-theme",
  }
}

export function exportBackupJson(state: ExtensionState): string {
  const payload: BackupPayload = {
    format: "gitea-github-theme-firefox-backup",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    state,
  }
  return JSON.stringify(payload, null, 2)
}

export function parseBackupJson(jsonText: string): ExtensionState {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw new Error("Invalid JSON file.")
  }

  const obj = asRecord(parsed)
  if (obj.format !== "gitea-github-theme-firefox-backup" || obj.schemaVersion !== 1 || !obj.state) {
    throw new Error("Unrecognized backup format. Expected a Gitea GitHub Theme Firefox backup file.")
  }

  const stateObj = asRecord(obj.state)
  if (typeof stateObj.enabled !== "boolean" || !stateObj.layout || !stateObj.overrides) {
    throw new Error("Backup file is missing required settings fields.")
  }

  return mergeWithDefaults(obj.state)
}
