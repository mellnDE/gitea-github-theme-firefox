// SPDX-License-Identifier: Apache-2.0
// Loads and caches the bundled theme catalog and individual theme CSS files.

import type { BundledThemeManifest } from "./types"
import { getBrowser } from "./webext"

let cachedManifest: BundledThemeManifest | null = null
const cssCache = new Map<string, string>()

export async function loadBundledManifest(): Promise<BundledThemeManifest> {
  if (cachedManifest) return cachedManifest
  const url = getBrowser().runtime.getURL("themes/manifest.json")
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Failed to load bundled theme manifest (HTTP ${res.status}).`)
  }
  const data = (await res.json()) as BundledThemeManifest
  cachedManifest = data
  return data
}

export async function loadBundledThemeCss(file: string): Promise<string> {
  const existing = cssCache.get(file)
  if (existing !== undefined) return existing
  const url = getBrowser().runtime.getURL(`themes/${file}`)
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Failed to load bundled theme "${file}" (HTTP ${res.status}).`)
  }
  const css = await res.text()
  cssCache.set(file, css)
  return css
}
