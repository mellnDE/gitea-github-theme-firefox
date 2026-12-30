// SPDX-License-Identifier: Apache-2.0
// Compiles upstream dist/theme-*.css into extension/dist/themes/ + manifest.json.

import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import os from "node:os"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const extRoot = path.resolve(__dirname, "..")
const repoRoot = path.resolve(extRoot, "..")
const upstreamDist = path.join(repoRoot, "dist")
const outThemesDir = path.join(extRoot, "dist", "themes")

const SERIES_LABELS = {
  default: "GitHub Default",
  "high-contrast": "High Contrast",
  colorblind: "Colorblind (Protanopia / Deuteranopia)",
  tritanopia: "Tritanopia",
  "high-contrast-colorblind": "High Contrast Colorblind",
  "high-contrast-tritanopia": "High Contrast Tritanopia",
  pink: "GitHub Pink",
  gitea: "Gitea Classic",
  catppuccin: "Catppuccin",
}

const SERIES_ORDER = [
  "default",
  "high-contrast",
  "colorblind",
  "tritanopia",
  "high-contrast-colorblind",
  "high-contrast-tritanopia",
  "pink",
  "gitea",
  "catppuccin",
]

function ensureUpstreamDist() {
  if (fs.existsSync(upstreamDist)) {
    const existing = fs.readdirSync(upstreamDist).filter(f => f.startsWith("theme-") && f.endsWith(".css"))
    if (existing.length > 0) return existing
  }
  console.log("[build-themes] Upstream dist/ missing, running `bun run build` in repo root...")
  const result = spawnSync("bun", ["run", "build"], { cwd: repoRoot, stdio: "inherit" })
  if (result.status !== 0) {
    throw new Error(`Upstream build failed with exit code ${result.status ?? "unknown"}`)
  }
  return fs.readdirSync(upstreamDist).filter(f => f.startsWith("theme-") && f.endsWith(".css"))
}

// Build the opt-in styles in isolation while the Gitea 29 adaptation is unmerged upstream.
function buildExperimentalThemes() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gitea-29-theme-"))
  try {
    for (const name of ["src", "assets", "package.json", "tsconfig.json", "vite.config.ts"]) {
      fs.cpSync(path.join(repoRoot, name), path.join(tempDir, name), { recursive: true })
    }
    fs.symlinkSync(path.join(repoRoot, "node_modules"), path.join(tempDir, "node_modules"), "junction")

    const patches = ["gitea-29-layout.patch", "gitea-29-heatmap.patch"]
      .map(file => path.join(extRoot, "upstream", file))
    const patched = spawnSync("git", ["apply", "-p0", ...patches], { cwd: tempDir, stdio: "inherit" })
    if (patched.status !== 0) throw new Error("Could not apply the Gitea 29 upstream patches.")

    const built = spawnSync("bun", ["run", "build"], { cwd: tempDir, stdio: "inherit" })
    if (built.status !== 0) throw new Error("Could not build the experimental Gitea 29 themes.")

    const dist = path.join(tempDir, "dist")
    return new Map(fs.readdirSync(dist).filter(file => file.endsWith(".css"))
      .map(file => [file, fs.readFileSync(path.join(dist, file), "utf8")]))
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

function unquote(value) {
  return value.trim().replace(/^["']|["']$/g, "").trim()
}

function parseMetaInfo(css) {
  const blockMatch = css.match(/gitea-theme-meta-info\s*\{([^}]*)\}/i)
  const meta = { displayName: null, colorScheme: null, colorblindType: null }
  if (!blockMatch) return meta
  const body = blockMatch[1]
  for (const decl of body.split(";")) {
    const idx = decl.indexOf(":")
    if (idx === -1) continue
    const prop = decl.slice(0, idx).trim().toLowerCase()
    const val = unquote(decl.slice(idx + 1))
    if (prop === "--theme-display-name") meta.displayName = val
    else if (prop === "--theme-color-scheme") meta.colorScheme = val.toLowerCase()
    else if (prop === "--theme-colorblind-type") meta.colorblindType = val
  }
  return meta
}

function extractVars(css) {
  const map = new Map()
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, "")
  const re = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;{}]+?)\s*(?=;|})/g
  let match
  while ((match = re.exec(cleaned)) !== null) {
    const key = match[1].toLowerCase()
    if (!map.has(key)) {
      map.set(key, match[2].trim())
    }
  }
  return map
}

function resolveVar(map, name, depth = 0) {
  if (depth > 5) return null
  const raw = map.get(name.toLowerCase())
  if (!raw) return null
  const varMatch = raw.match(/^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)$/)
  if (varMatch) {
    return resolveVar(map, varMatch[1], depth + 1) ?? (varMatch[2]?.trim() || null)
  }
  return raw
}

function firstColor(map, candidates, fallback) {
  for (const key of candidates) {
    const resolved = resolveVar(map, key)
    if (resolved && !resolved.includes("var(") && !resolved.includes("gradient")) {
      return resolved
    }
  }
  return fallback
}

function inferSeriesFromId(id) {
  const base = id.replace(/^theme-github-/, "")
  for (const prefix of [...SERIES_ORDER].sort((a, b) => b.length - a.length)) {
    if (prefix === "default") continue
    if (base.startsWith(`${prefix}-`) || base === prefix) {
      return prefix
    }
  }
  return "default"
}

function prettifyId(id) {
  return id
    .replace(/^theme-/, "")
    .split("-")
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}

function main() {
  const cssFiles = ensureUpstreamDist().sort()
  const experimentalThemes = buildExperimentalThemes()
  const upstreamPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"))

  fs.rmSync(outThemesDir, { recursive: true, force: true })
  fs.mkdirSync(outThemesDir, { recursive: true })

  const themes = []
  const autoPresets = []

  for (const fileName of cssFiles) {
    const id = fileName.replace(/\.css$/, "")
    const css = fs.readFileSync(path.join(upstreamDist, fileName), "utf8")
    const meta = parseMetaInfo(css)
    const series = inferSeriesFromId(id)

    const isAutoWrapper = meta.colorScheme === "auto" || /^\s*@import\s+["']\.\/theme-/m.test(css)
    if (isAutoWrapper) {
      const darkMatch = css.match(/@import\s+["']\.\/([^"']+)\.css["'][^;]*prefers-color-scheme\s*:\s*dark/i)
      const lightMatch = css.match(/@import\s+["']\.\/([^"']+)\.css["'][^;]*prefers-color-scheme\s*:\s*light/i)
      if (darkMatch && lightMatch) {
        autoPresets.push({
          id,
          name: meta.displayName || prettifyId(id),
          series,
          darkThemeId: darkMatch[1],
          lightThemeId: lightMatch[1],
          ...(meta.colorblindType ? { colorblindType: meta.colorblindType } : {}),
        })
      }
      continue
    }

    const vars = extractVars(css)
    const isDarkFlag = resolveVar(vars, "--is-dark-theme")
    const colorScheme =
      meta.colorScheme === "dark" || meta.colorScheme === "light"
        ? meta.colorScheme
        : isDarkFlag === "true"
          ? "dark"
          : "light"
    const isDark = colorScheme === "dark"

    const body = firstColor(vars, ["--color-body"], isDark ? "#0d1117" : "#ffffff")
    const nav = firstColor(vars, ["--color-nav-bg", "--color-header-bar"], isDark ? "#010409" : "#f6f8fa")
    const surface = firstColor(
      vars,
      ["--color-box-header", "--color-menu", "--color-card", "--color-box-body"],
      isDark ? "#161b22" : "#f6f8fa"
    )
    const primary = firstColor(vars, ["--color-primary"], isDark ? "#4493f8" : "#0969da")
    const text = firstColor(vars, ["--color-text", "--color-text-dark"], isDark ? "#f0f6fc" : "#1f2328")

    fs.writeFileSync(path.join(outThemesDir, fileName), css, "utf8")

    let experimentalFile
    if (id.startsWith("theme-github-") && series !== "gitea" && series !== "catppuccin") {
      const experimentalCss = experimentalThemes.get(fileName)
      if (!experimentalCss) throw new Error(`Missing experimental theme for ${fileName}`)
      experimentalFile = `experimental-${fileName}`
      fs.writeFileSync(path.join(outThemesDir, experimentalFile), experimentalCss, "utf8")
    }

    themes.push({
      id,
      name: meta.displayName || prettifyId(id),
      series,
      colorScheme,
      ...(meta.colorblindType ? { colorblindType: meta.colorblindType } : {}),
      file: fileName,
      ...(experimentalFile ? { experimentalFile } : {}),
      swatches: { body, surface, nav, primary, text },
    })
  }

  const series = SERIES_ORDER.filter(id => themes.some(t => t.series === id)).map(id => ({
    id,
    label: SERIES_LABELS[id] || id,
  }))

  themes.sort((a, b) => {
    const si = SERIES_ORDER.indexOf(a.series) - SERIES_ORDER.indexOf(b.series)
    if (si !== 0) return si
    return a.name.localeCompare(b.name)
  })

  autoPresets.sort((a, b) => {
    const si = SERIES_ORDER.indexOf(a.series) - SERIES_ORDER.indexOf(b.series)
    if (si !== 0) return si
    return a.name.localeCompare(b.name)
  })

  const manifest = {
    upstreamVersion: upstreamPkg.version || "unknown",
    generatedAt: new Date().toISOString(),
    series,
    themes,
    autoPresets,
  }

  fs.writeFileSync(path.join(outThemesDir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8")
  console.log(
    `[build-themes] Bundled ${themes.length} concrete themes and ${autoPresets.length} auto presets (upstream v${manifest.upstreamVersion}).`
  )
}

main()
