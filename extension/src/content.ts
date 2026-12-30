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

const FAST_PAINT_KEY = "__ggt_fast_paint_v1__"
const MAX_FAST_PAINT_CHARS = 300_000

const ggtWindow = window as unknown as { __ggtInitialized?: boolean }

if (!ggtWindow.__ggtInitialized) {
  ggtWindow.__ggtInitialized = true
  installGitGudLinks(document)

  let activePayload: ThemePayload | null = null
  const apply = (payload: ThemePayload | null) => {
    applyThemePayload(document, payload)
    activePayload = payload
  }
  let pendingRefresh = false
  let refreshInFlight = false
  let observerScheduled = false

  // 1. Synchronous paint guard using per-origin sessionStorage cache to avoid white/dark flashes.
  try {
    const rawCache = window.sessionStorage.getItem(FAST_PAINT_KEY)
    if (rawCache) {
      const parsed = JSON.parse(rawCache) as Partial<ThemePayload>
      if (
        typeof parsed.themeId === "string" &&
        (parsed.colorScheme === "dark" || parsed.colorScheme === "light") &&
        typeof parsed.themeCss === "string" &&
        typeof parsed.overrideCss === "string"
      ) {
        apply({
          themeId: parsed.themeId,
          colorScheme: parsed.colorScheme,
          themeCss: parsed.themeCss,
          overrideCss: parsed.overrideCss,
          keepNativeTheme: parsed.keepNativeTheme === true,
        })
      }
    }
  } catch {
    // Ignore storage access or malformed cache errors.
  }

  // 2. Keep native theme links in sync and managed styles last in <head>.
  const reconcileHead = () => {
    observerScheduled = false
    if (!activePayload) return
    syncNativeThemeLinks(document, !activePayload.keepNativeTheme)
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
    if (!activePayload || observerScheduled) return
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
      const [state, manifest] = await Promise.all([loadState(), loadBundledManifest()])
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
        apply(null)
        saveFastPaint(null)
        return
      }

      let themeCss = ""
      let keepNativeTheme = false
      let colorScheme: ColorScheme = prefersDark ? "dark" : "light"

      if (resolution.source === "custom") {
        const custom = state.customThemes[resolution.themeId]
        if (!custom) {
          apply(null)
          saveFastPaint(null)
          return
        }
        themeCss = custom.css
        colorScheme = custom.colorScheme
      } else {
        const meta = bundledById.get(resolution.themeId)
        if (!meta) {
          apply(null)
          saveFastPaint(null)
          return
        }
        const experimentalFile = state.experimentalGithubTheme ? meta.experimentalFile : undefined
        keepNativeTheme = Boolean(experimentalFile)
        themeCss = await loadBundledThemeCss(experimentalFile ?? meta.file)
        colorScheme = meta.colorScheme
      }

      const overrideCss = buildOverrideCss(state.layout, state.overrides, colorScheme === "dark")
      const payload: ThemePayload = {
        themeId: resolution.themeId,
        colorScheme,
        themeCss,
        overrideCss,
        keepNativeTheme,
      }
      apply(payload)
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
