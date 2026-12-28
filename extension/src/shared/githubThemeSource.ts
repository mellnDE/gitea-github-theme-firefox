// SPDX-License-Identifier: Apache-2.0

import { MAX_THEME_CSS_BYTES } from "./storage"
import { createCustomThemeFromCss, downloadThemeCss, parseGiteaThemeCss, parseImports } from "./themeParser"
import type { CustomTheme, GitHubThemeSource } from "./types"

const repositoryPattern = /^[a-z\d][a-z\d-]*\/[a-z\d_.-]+$/i
const cssPathPattern = /^(?:[\w.-]+\/)*[\w.-]+\.css$/i
const tagPattern = /^[a-z\d][a-z\d._+-]*$/i
const maxFiles = 24

function validPath(path: string): boolean {
  return cssPathPattern.test(path) && !path.split("/").some(part => part === ".." || part === ".")
}

export function parseGitHubThemeReference(url: string, cssPath: string): Omit<GitHubThemeSource, "tag"> {
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    throw new Error("Enter a GitHub repository URL.")
  }
  const repository = parsed.pathname.slice(1).replace(/\/$/, "")
  if (parsed.origin !== "https://github.com" || parsed.username || parsed.password || !repositoryPattern.test(repository)) {
    throw new Error("Enter a repository URL in the form https://github.com/owner/repository.")
  }
  const path = cssPath.trim()
  if (!validPath(path)) throw new Error("Enter a repository-relative .css file path.")
  return { repository: repository.toLowerCase(), path }
}

export async function fetchGitHubTheme(
  source: Omit<GitHubThemeSource, "tag"> & { tag?: string }
): Promise<CustomTheme | null> {
  const reference = parseGitHubThemeReference(`https://github.com/${source.repository}`, source.path)
  const signal = AbortSignal.timeout(25_000)
  const release = await fetch(`https://api.github.com/repos/${reference.repository}/releases/latest`, {
    signal,
    credentials: "omit",
    cache: "no-store",
  })
  if (release.status === 404) throw new Error("GitHub has no published stable release for this repository.")
  if (!release.ok) throw new Error(`GitHub returned HTTP ${release.status}. Try again later.`)
  const { tag_name: tag } = await release.json()
  if (typeof tag !== "string" || !tagPattern.test(tag)) throw new Error("This release tag format is unsupported.")
  if (tag === source.tag) return null

  const root = new URL(`https://raw.githubusercontent.com/${reference.repository}/refs/tags/${encodeURIComponent(tag)}/`)
  const requested = new Set<string>()
  const files = new Map<string, string>()
  let totalLength = 0

  async function resolve(path: string, ancestors: Set<string>): Promise<string> {
    if (ancestors.has(path)) throw new Error(`Circular CSS import in ${path}.`)
    const cached = files.get(path)
    if (cached !== undefined) return cached
    if (requested.size >= maxFiles) throw new Error(`A theme can reference up to ${maxFiles} CSS files.`)
    requested.add(path)
    const url = new URL(path, root)
    let css = await downloadThemeCss(url, signal)
    if (path === reference.path && parseGiteaThemeCss(css).isAutoWrapper) {
      throw new Error("Choose a concrete light or dark CSS file. You can pair linked themes in Auto mode.")
    }
    totalLength += css.length
    if (totalLength > MAX_THEME_CSS_BYTES) throw new Error("Theme CSS exceeds the 2 MB size limit.")
    for (const imp of parseImports(css).reverse()) {
      const replaceImport = (styles: string) => {
        css = css.slice(0, imp.index) + styles + css.slice(imp.index + imp.fullMatch.length)
      }
      if (imp.isRemote) {
        replaceImport("")
        continue
      }
      if (!/^[\w./-]+\.css$/i.test(imp.target) || imp.target.startsWith("/") || /^(layer|supports)\b/i.test(imp.media)) {
        throw new Error(`Unsupported CSS import in ${path}.`)
      }
      const imported = new URL(imp.target, url)
      if (!imported.href.startsWith(root.href)) throw new Error(`CSS import in ${path} leaves the repository release.`)
      const target = imported.pathname.slice(root.pathname.length)
      if (!validPath(target)) throw new Error(`Invalid CSS import in ${path}.`)
      const styles = await resolve(target, new Set([...ancestors, path]))
      replaceImport(imp.media ? `@media ${imp.media} {\n${styles}\n}` : styles)
      if (css.length > MAX_THEME_CSS_BYTES) throw new Error("Expanded theme CSS exceeds the 2 MB size limit.")
    }
    if (/@import\b/i.test(css.replace(/\/\*[\s\S]*?\*\//g, ""))) throw new Error(`Unsupported CSS import in ${path}.`)
    files.set(path, css)
    return css
  }

  const css = await resolve(reference.path, new Set())
  const { theme } = createCustomThemeFromCss(css, reference.path.split("/").at(-1)!)
  return { ...theme, githubSource: { ...reference, tag } }
}
