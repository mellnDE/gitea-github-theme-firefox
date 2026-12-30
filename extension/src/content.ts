// SPDX-License-Identifier: Apache-2.0
// Zero-FOUC content script injected at document_start with live storage & OS theme hot-swapping.

import { loadBundledManifest, loadBundledThemeCss } from "./shared/catalog"
import { installGitGudLinks } from "./shared/gitgud"
import { buildOverrideCss } from "./shared/overrideCss"
import {
  OVERRIDE_STYLE_ID,
  THEME_STYLE_ID,
  applyThemePayload,
  isGiteaNativeThemeLink,
  placeManagedStyles,
  syncNativeThemeLinks,
  type ThemePayload,
} from "./shared/pageEngine"
import { STORAGE_KEY, loadState, resolveEffectiveThemeForHost } from "./shared/storage"
import type { ColorScheme } from "./shared/types"
import { getBrowser } from "./shared/webext"

const FAST_PAINT_KEY = "__ggt_fast_paint_v2__"
const MAX_FAST_PAINT_CHARS = 300_000

interface FastPaintCache {
  themeId: string
  colorScheme: ColorScheme
  themeCss: string
  overrideCss: string
}

const ggtWindow = window as unknown as { __ggtInitialized?: boolean }

function initialize() {
  installGitGudLinks(document)

  let isThemeActive = false
  let pendingRefresh = false
  let refreshInFlight = false
  let observerScheduled = false

  // 1. Synchronous paint guard using per-origin sessionStorage cache to avoid white/dark flashes.
  try {
    const rawCache = window.sessionStorage.getItem(FAST_PAINT_KEY)
    if (rawCache) {
      const parsed = JSON.parse(rawCache) as Partial<FastPaintCache>
      if (
        typeof parsed.themeId === "string" &&
        (parsed.colorScheme === "dark" || parsed.colorScheme === "light") &&
        typeof parsed.themeCss === "string" &&
        typeof parsed.overrideCss === "string"
      ) {
        isThemeActive = true
        applyThemePayload(document, {
          themeId: parsed.themeId,
          colorScheme: parsed.colorScheme,
          themeCss: parsed.themeCss,
          overrideCss: parsed.overrideCss,
        })
      }
    }
  } catch {
    // Ignore storage access or malformed cache errors.
  }

  // 2. Keep native theme stylesheets disabled and our managed <style> nodes last in <head>.
  const reconcileHead = () => {
    observerScheduled = false
    if (!isThemeActive) return
    syncNativeThemeLinks(document, true)
    const themeStyle = document.getElementById(THEME_STYLE_ID)
    const overrideStyle = document.getElementById(OVERRIDE_STYLE_ID)
    if (
      themeStyle &&
      overrideStyle &&
      themeStyle.tagName.toLowerCase() === "style" &&
      overrideStyle.tagName.toLowerCase() === "style"
    ) {
      placeManagedStyles(document, themeStyle as HTMLStyleElement, overrideStyle as HTMLStyleElement)
    }
  }

  const observer = new MutationObserver(mutations => {
    if (!isThemeActive || observerScheduled) return
    let needsReconcile = false
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue
        const elem = node as Element
        if (
          elem.tagName.toLowerCase() === "head" ||
          isGiteaNativeThemeLink(elem) ||
          (elem.tagName.toLowerCase() === "link" && elem.parentElement === document.head) ||
          (elem.tagName.toLowerCase() === "style" && !elem.hasAttribute("data-ggt-managed"))
        ) {
          needsReconcile = true
          break
        }
      }
      if (needsReconcile) break
    }
    if (needsReconcile) {
      observerScheduled = true
      queueMicrotask(reconcileHead)
    }
  })

  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true })
  }

  // 3. Authoritative async sync from browser.storage.local + bundled catalog.
  const saveFastPaint = (payload: ThemePayload | null) => {
    try {
      if (!payload) {
        window.sessionStorage.removeItem(FAST_PAINT_KEY)
        return
      }
      const serialized = JSON.stringify(payload)
      if (serialized.length <= MAX_FAST_PAINT_CHARS) {
        window.sessionStorage.setItem(FAST_PAINT_KEY, serialized)
      } else {
        window.sessionStorage.removeItem(FAST_PAINT_KEY)
      }
    } catch {
      // sessionStorage may be unavailable or full on restricted pages.
    }
  }

  const refreshTheme = async () => {
    if (refreshInFlight) {
      pendingRefresh = true
      return
    }
    refreshInFlight = true
    try {
      const state = await loadState()
      const site = state.sites[window.location.hostname]
      // Firefox match patterns cover every port on a host. Apply only to the configured origin.
      if (site?.origin !== window.location.origin) {
        isThemeActive = false
        applyThemePayload(document, null)
        saveFastPaint(null)
        return
      }
      const manifest = await loadBundledManifest()
      const bundledById = new Map(manifest.themes.map(t => [t.id, t]))
      const prefersDark =
        typeof window.matchMedia === "function"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
          : true

      const resolution = resolveEffectiveThemeForHost(
        state,
        window.location.hostname,
        prefersDark,
        new Set(bundledById.keys())
      )

      if (!resolution.active) {
        isThemeActive = false
        applyThemePayload(document, null)
        saveFastPaint(null)
        return
      }

      let themeCss = ""
      let colorScheme: ColorScheme = prefersDark ? "dark" : "light"

      if (resolution.source === "custom") {
        const custom = state.customThemes[resolution.themeId]
        if (!custom) {
          isThemeActive = false
          applyThemePayload(document, null)
          saveFastPaint(null)
          return
        }
        themeCss = custom.css
        colorScheme = custom.colorScheme
      } else {
        const meta = bundledById.get(resolution.themeId)
        if (!meta) {
          isThemeActive = false
          applyThemePayload(document, null)
          saveFastPaint(null)
          return
        }
        const file = (state.experimentalGithubTheme && meta.experimentalFile) || meta.file
        themeCss = await loadBundledThemeCss(file)
        colorScheme = meta.colorScheme
      }

      const overrideCss = buildOverrideCss(state.layout, state.overrides, colorScheme === "dark")
      const payload: ThemePayload = {
        themeId: resolution.themeId,
        colorScheme,
        themeCss,
        overrideCss,
      }
      isThemeActive = true
      applyThemePayload(document, payload)
      saveFastPaint(payload)
    } catch (err) {
      console.error("[Gitea GitHub Theme] Failed to apply theme:", err)
    } finally {
      refreshInFlight = false
      if (pendingRefresh) {
        pendingRefresh = false
        void refreshTheme()
      }
    }
  }

  void refreshTheme()

  // 4. Instant hot-swap when settings or OS color scheme change.
  const browserApi = getBrowser()
  browserApi.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && STORAGE_KEY in changes) {
      void refreshTheme()
    }
  })

  if (typeof window.matchMedia === "function") {
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    mq.addEventListener("change", () => {
      void refreshTheme()
    })
  }
}

if (!ggtWindow.__ggtInitialized) {
  ggtWindow.__ggtInitialized = true
  if (document.documentElement) {
    initialize()
  } else {
    const rootObserver = new MutationObserver(() => {
      if (!document.documentElement) return
      rootObserver.disconnect()
      initialize()
    })
    rootObserver.observe(document, { childList: true })
  }
}
