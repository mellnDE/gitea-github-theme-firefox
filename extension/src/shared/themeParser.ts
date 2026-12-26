// SPDX-License-Identifier: Apache-2.0
// Universal Gitea theme CSS parser, multi-file @import resolver, and URL importer.

import type { ColorScheme, CustomTheme, MultiFileAutoPair, MultiFileImportResult, ParsedThemeResult, ThemeSwatches } from "./types"
import { MAX_THEME_CSS_BYTES } from "./storage"

function unquote(value: string): string {
  return value.trim().replace(/^["']|["']$/g, "").trim()
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "theme"
}

function shortHash(text: string): string {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36).slice(0, 6)
}

function basename(filePath: string): string {
  const parts = filePath.split(/[\\/]/)
  return (parts[parts.length - 1] || filePath).trim()
}

function prettifyFileName(fileName: string): string {
  return basename(fileName)
    .replace(/\.css$/i, "")
    .replace(/^theme-/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, c => c.toUpperCase())
    .trim() || "Imported Theme"
}

function parseMetaInfo(css: string): { displayName: string | null; colorScheme: string | null } {
  const match = css.match(/gitea-theme-meta-info\s*\{([^}]*)\}/i)
  if (!match) return { displayName: null, colorScheme: null }
  let displayName: string | null = null
  let colorScheme: string | null = null
  for (const decl of match[1].split(";")) {
    const idx = decl.indexOf(":")
    if (idx === -1) continue
    const prop = decl.slice(0, idx).trim().toLowerCase()
    const val = unquote(decl.slice(idx + 1))
    if (prop === "--theme-display-name" && val) displayName = val
    else if (prop === "--theme-color-scheme" && val) colorScheme = val.toLowerCase()
  }
  return { displayName, colorScheme }
}

export function extractRootVariables(css: string): Map<string, string> {
  const map = new Map<string, string>()
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, "")
  const re = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;{}]+?)\s*(?=;|})/g
  let match: RegExpExecArray | null
  while ((match = re.exec(cleaned)) !== null) {
    const key = match[1].toLowerCase()
    if (!map.has(key)) {
      map.set(key, match[2].trim())
    }
  }
  return map
}

function resolveVar(vars: Map<string, string>, name: string, depth = 0): string | null {
  if (depth > 5) return null
  const raw = vars.get(name.toLowerCase())
  if (!raw) return null
  const match = raw.match(/^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)$/)
  if (match) {
    return resolveVar(vars, match[1], depth + 1) ?? (match[2]?.trim() || null)
  }
  return raw
}

function parseColorToRgb(value: string | null): [number, number, number] | null {
  if (!value) return null
  const v = value.trim().toLowerCase()
  const hex6 = v.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/)
  if (hex6) {
    const n = parseInt(hex6[1], 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const hex3 = v.match(/^#([0-9a-f]{3})$/)
  if (hex3) {
    const s = hex3[1]
    return [parseInt(s[0] + s[0], 16), parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16)]
  }
  const rgb = v.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/)
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  }
  return null
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const ch = [r, g, b].map(v => {
    const s = Math.max(0, Math.min(255, v)) / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}

export function detectColorScheme(
  css: string,
  metaScheme: string | null,
  vars: Map<string, string>
): ColorScheme {
  if (metaScheme === "dark") return "dark"
  if (metaScheme === "light") return "light"

  const isDarkVar = resolveVar(vars, "--is-dark-theme")?.toLowerCase()
  if (isDarkVar === "true") return "dark"
  if (isDarkVar === "false") return "light"

  const colorSchemeMatch = css.match(/color-scheme\s*:\s*(dark|light)/i)
  if (colorSchemeMatch) {
    return colorSchemeMatch[1].toLowerCase() === "dark" ? "dark" : "light"
  }

  const bodyColor = resolveVar(vars, "--color-body")
  const rgb = parseColorToRgb(bodyColor)
  if (rgb) {
    return relativeLuminance(rgb) < 0.45 ? "dark" : "light"
  }

  return "dark"
}

export function extractSwatches(vars: Map<string, string>, scheme: ColorScheme): ThemeSwatches {
  const isDark = scheme === "dark"
  const pick = (candidates: string[], fallback: string): string => {
    for (const name of candidates) {
      const val = resolveVar(vars, name)
      if (val && !val.includes("var(") && !val.includes("gradient")) return val
    }
    return fallback
  }

  return {
    body: pick(["--color-body"], isDark ? "#0d1117" : "#ffffff"),
    surface: pick(
      ["--color-box-header", "--color-menu", "--color-card", "--color-box-body"],
      isDark ? "#161b22" : "#f6f8fa"
    ),
    nav: pick(["--color-nav-bg", "--color-header-bar"], isDark ? "#010409" : "#f6f8fa"),
    primary: pick(["--color-primary", "--color-accent"], isDark ? "#4493f8" : "#0969da"),
    text: pick(["--color-text", "--color-text-dark"], isDark ? "#f0f6fc" : "#1f2328"),
  }
}

interface ParsedImport {
  fullMatch: string
  target: string
  media: string
  isRemote: boolean
}

function parseImports(css: string): ParsedImport[] {
  const results: ParsedImport[] = []
  const re = /@import\s+(?:url\(\s*["']?([^"')]+)["']?\s*\)|["']([^"']+)["'])([^;]*);/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(css)) !== null) {
    const target = (match[1] || match[2] || "").trim()
    const media = (match[3] || "").trim()
    const isRemote = /^(?:https?:)?\/\//i.test(target)
    results.push({ fullMatch: match[0], target, media, isRemote })
  }
  return results
}

export function parseGiteaThemeCss(css: string, fallbackName = "Imported Theme"): ParsedThemeResult {
  const warnings: string[] = []
  const meta = parseMetaInfo(css)
  const imports = parseImports(css)

  const autoImports: { light?: string; dark?: string } = {}
  const relativeImports: string[] = []
  let cleanedCss = css

  for (const imp of imports) {
    if (imp.isRemote) {
      cleanedCss = cleanedCss.replace(imp.fullMatch, `/* stripped remote import: ${imp.target} */`)
      warnings.push(
        `Removed external @import "${imp.target}" for offline reliability and browser security.`
      )
      continue
    }

    if (/prefers-color-scheme\s*:\s*dark/i.test(imp.media)) {
      autoImports.dark = basename(imp.target)
    } else if (/prefers-color-scheme\s*:\s*light/i.test(imp.media)) {
      autoImports.light = basename(imp.target)
    } else {
      relativeImports.push(imp.target)
      warnings.push(
        `References local @import "${imp.target}". Upload sibling CSS files together to inline them automatically.`
      )
    }
  }

  const strippedOfMeta = cleanedCss
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@import[^;]*;/gi, "")
    .replace(/gitea-theme-meta-info\s*\{[^}]*\}/gi, "")
    .trim()

  const isAutoWrapper =
    (meta.colorScheme === "auto" || Boolean(autoImports.light || autoImports.dark)) &&
    strippedOfMeta.length === 0

  const vars = extractRootVariables(cleanedCss)
  const colorScheme = detectColorScheme(cleanedCss, meta.colorScheme, vars)
  const swatches = extractSwatches(vars, colorScheme)
  const name = meta.displayName || prettifyFileName(fallbackName)

  return {
    name,
    colorScheme,
    isAutoWrapper,
    autoImports,
    relativeImports,
    css: cleanedCss,
    swatches,
    warnings,
  }
}

function makeCustomThemeId(name: string, css: string): string {
  return `custom-${slugify(name)}-${shortHash(`${name}:${css}`)}`
}

export function createCustomThemeFromCss(
  css: string,
  fallbackName: string,
  sourceUrl?: string
): { theme: CustomTheme; parsed: ParsedThemeResult } {
  const parsed = parseGiteaThemeCss(css, fallbackName)
  const now = new Date().toISOString()
  const theme: CustomTheme = {
    id: makeCustomThemeId(parsed.name, parsed.css),
    name: parsed.name,
    colorScheme: parsed.colorScheme,
    css: parsed.css,
    swatches: parsed.swatches,
    ...(sourceUrl ? { sourceUrl } : {}),
    importedAt: now,
    warnings: parsed.warnings,
  }
  return { theme, parsed }
}

export function resolveMultiFileImport(
  files: Array<{ name: string; content: string }>
): MultiFileImportResult {
  const warnings: string[] = []
  const byBasename = new Map<string, { name: string; content: string }>()
  for (const file of files) {
    byBasename.set(basename(file.name).toLowerCase(), file)
  }

  const themes: CustomTheme[] = []
  const idByBasename = new Map<string, string>()
  const autoCandidates: Array<{ name: string; light?: string; dark?: string }> = []

  for (const file of files) {
    if (file.content.length > MAX_THEME_CSS_BYTES) {
      warnings.push(`Skipped "${file.name}" because it exceeds the 2 MB limit.`)
      continue
    }

    const initial = parseGiteaThemeCss(file.content, file.name)
    if (initial.isAutoWrapper) {
      autoCandidates.push({
        name: initial.name,
        light: initial.autoImports.light,
        dark: initial.autoImports.dark,
      })
      continue
    }

    let inlinedCss = file.content
    const fileWarnings: string[] = []

    const imports = parseImports(file.content)
    for (const imp of imports) {
      if (imp.isRemote) {
        inlinedCss = inlinedCss.replace(imp.fullMatch, `/* stripped remote import: ${imp.target} */`)
        fileWarnings.push(`Removed external @import "${imp.target}" for offline reliability.`)
        continue
      }
      const sibling = byBasename.get(basename(imp.target).toLowerCase())
      if (sibling && sibling.name !== file.name) {
        inlinedCss = inlinedCss.replace(imp.fullMatch, `/* inlined ${imp.target} */\n${sibling.content}\n`)
      } else {
        fileWarnings.push(
          `Unresolved @import "${imp.target}" in "${file.name}". Include that file when uploading if styles look incomplete.`
        )
      }
    }

    const finalParsed = parseGiteaThemeCss(inlinedCss, file.name)
    // Preserve our resolved warnings rather than duplicating base relative warnings for already-inlined imports
    const mergedWarnings = [...new Set(fileWarnings)]
    const theme: CustomTheme = {
      id: makeCustomThemeId(finalParsed.name, inlinedCss),
      name: finalParsed.name,
      colorScheme: finalParsed.colorScheme,
      css: inlinedCss,
      swatches: finalParsed.swatches,
      importedAt: new Date().toISOString(),
      warnings: mergedWarnings,
    }
    themes.push(theme)
    idByBasename.set(basename(file.name).toLowerCase(), theme.id)
    for (const w of mergedWarnings) warnings.push(w)
  }

  const autoPairs: MultiFileAutoPair[] = []
  for (const auto of autoCandidates) {
    const lightThemeId = auto.light ? idByBasename.get(auto.light.toLowerCase()) : undefined
    const darkThemeId = auto.dark ? idByBasename.get(auto.dark.toLowerCase()) : undefined
    if (lightThemeId && darkThemeId) {
      autoPairs.push({ name: auto.name, lightThemeId, darkThemeId })
    } else {
      warnings.push(
        `Auto theme "${auto.name}" references missing sibling files (${[auto.light, auto.dark].filter(Boolean).join(", ")}). You can still pair Light and Dark themes manually in the Dashboard.`
      )
    }
  }

  return { themes, autoPairs, warnings }
}

export async function fetchThemeFromUrl(
  rawUrl: string
): Promise<{ theme: CustomTheme; parsed: ParsedThemeResult }> {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(rawUrl.trim())
  } catch {
    throw new Error("Please enter a valid URL starting with https://")
  }

  const isLocalHttp =
    parsedUrl.protocol === "http:" &&
    (parsedUrl.hostname === "localhost" || parsedUrl.hostname === "127.0.0.1")
  if (parsedUrl.protocol !== "https:" && !isLocalHttp) {
    throw new Error("Only https:// URLs are allowed for remote theme imports.")
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)

  let response: Response
  try {
    response = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      cache: "no-store",
    })
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Timed out after 15 seconds while downloading the theme CSS.")
    }
    throw new Error(
      "Could not fetch that URL (network or CORS restriction). Try downloading the .css file and uploading or pasting it instead."
    )
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    throw new Error(`Server returned HTTP ${response.status} while fetching theme CSS.`)
  }

  const content = await response.text()
  if (content.length === 0) {
    throw new Error("The URL returned an empty response.")
  }
  if (content.length > MAX_THEME_CSS_BYTES) {
    throw new Error("Theme CSS exceeds the 2 MB maximum size limit.")
  }
  if (/^\s*(?:<!doctype\s+html|<html[\s>])/i.test(content)) {
    throw new Error("The URL returned an HTML page instead of a CSS file. Use the raw CSS file URL.")
  }

  const fallbackName = basename(parsedUrl.pathname) || parsedUrl.hostname
  const result = createCustomThemeFromCss(content, fallbackName, parsedUrl.toString())
  result.theme.updatedAt = new Date().toISOString()
  return result
}
