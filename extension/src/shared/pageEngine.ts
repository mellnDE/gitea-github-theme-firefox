// SPDX-License-Identifier: Apache-2.0
// Pure DOM styling engine for disabling Gitea's native theme stylesheet and injecting our hot-swap layers.

import type { ColorScheme } from "./types"

export const THEME_STYLE_ID = "ggt-theme-style"
export const OVERRIDE_STYLE_ID = "ggt-overrides-style"
const DISABLED_ATTR = "data-ggt-disabled"
const ORIGINAL_THEME_ATTR = "data-ggt-original-theme"

export interface ThemePayload {
  themeId: string
  colorScheme: ColorScheme
  themeCss: string
  overrideCss: string
  keepNativeTheme?: boolean
}

const GITEA_THEME_LINK_RE = /(?:^|\/)(?:assets\/)?css\/theme-[^/?#]+\.css(?:[?#]|$)/i

export function isGiteaNativeThemeLink(el: Element): el is HTMLLinkElement {
  if (el.tagName.toLowerCase() !== "link") return false
  const rel = (el.getAttribute("rel") || "").toLowerCase()
  if (!rel.split(/\s+/).includes("stylesheet")) return false
  const href = el.getAttribute("href") || ""
  return GITEA_THEME_LINK_RE.test(href)
}

export function syncNativeThemeLinks(doc: Document, disable: boolean): void {
  const links = doc.querySelectorAll('link[rel~="stylesheet"]')
  for (const link of links) {
    if (!isGiteaNativeThemeLink(link)) continue
    if (disable) {
      if (!link.hasAttribute(DISABLED_ATTR)) {
        link.setAttribute(DISABLED_ATTR, "true")
      }
      link.disabled = true
    } else if (link.hasAttribute(DISABLED_ATTR)) {
      link.disabled = false
      link.removeAttribute(DISABLED_ATTR)
    }
  }
}

function getOrCreateStyle(doc: Document, id: string): HTMLStyleElement {
  const existing = doc.getElementById(id)
  if (existing && existing.tagName.toLowerCase() === "style") {
    return existing as HTMLStyleElement
  }
  const style = doc.createElement("style")
  style.id = id
  style.setAttribute("data-ggt-managed", "true")
  return style
}

export function placeManagedStyles(doc: Document, themeStyle: HTMLStyleElement, overrideStyle: HTMLStyleElement): void {
  const target = doc.head || doc.documentElement
  if (!target) return
  if (themeStyle.parentElement !== target || themeStyle.nextElementSibling !== overrideStyle) {
    target.appendChild(themeStyle)
    target.appendChild(overrideStyle)
  } else if (overrideStyle.parentElement !== target || overrideStyle.nextElementSibling !== null) {
    target.appendChild(overrideStyle)
  }
}

function restoreNativeThemeName(root: HTMLElement): void {
  if (!root.hasAttribute(ORIGINAL_THEME_ATTR)) return
  const original = root.getAttribute(ORIGINAL_THEME_ATTR)
  if (original) root.setAttribute("data-theme", original)
  else root.removeAttribute("data-theme")
  root.removeAttribute(ORIGINAL_THEME_ATTR)
}

export function applyThemePayload(doc: Document, payload: ThemePayload | null): void {
  const root = doc.documentElement
  if (!root) return

  if (!payload) {
    doc.getElementById(THEME_STYLE_ID)?.remove()
    doc.getElementById(OVERRIDE_STYLE_ID)?.remove()
    syncNativeThemeLinks(doc, false)

    restoreNativeThemeName(root)
    if (root.style.colorScheme) {
      root.style.colorScheme = ""
    }
    return
  }

  syncNativeThemeLinks(doc, !payload.keepNativeTheme)

  if (payload.keepNativeTheme) {
    restoreNativeThemeName(root)
  } else {
    if (!root.hasAttribute(ORIGINAL_THEME_ATTR)) {
      root.setAttribute(ORIGINAL_THEME_ATTR, root.getAttribute("data-theme") || "")
    }
    root.setAttribute("data-theme", payload.themeId.replace(/^theme-/, ""))
  }
  root.style.colorScheme = payload.colorScheme

  const themeStyle = getOrCreateStyle(doc, THEME_STYLE_ID)
  if (themeStyle.textContent !== payload.themeCss) {
    themeStyle.textContent = payload.themeCss
  }

  const overrideStyle = getOrCreateStyle(doc, OVERRIDE_STYLE_ID)
  if (overrideStyle.textContent !== payload.overrideCss) {
    overrideStyle.textContent = payload.overrideCss
  }

  placeManagedStyles(doc, themeStyle, overrideStyle)
}
