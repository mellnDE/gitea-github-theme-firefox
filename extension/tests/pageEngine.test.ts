// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest"
import {
  OVERRIDE_STYLE_ID,
  THEME_STYLE_ID,
  applyThemePayload,
  isGiteaNativeThemeLink,
} from "../src/shared/pageEngine"

describe("pageEngine (DOM)", () => {
  it("detects Gitea native theme links accurately", () => {
    document.head.replaceChildren()
    const native = document.createElement("link")
    native.rel = "stylesheet"
    native.href = "https://gitea.com/assets/css/theme-gitea-auto.css?v=1.28"

    const legacy = document.createElement("link")
    legacy.rel = "stylesheet"
    legacy.href = "/css/theme-arc-green.css"

    const base = document.createElement("link")
    base.rel = "stylesheet"
    base.href = "https://gitea.com/assets/css/index.css"

    expect(isGiteaNativeThemeLink(native)).toBe(true)
    expect(isGiteaNativeThemeLink(legacy)).toBe(true)
    expect(isGiteaNativeThemeLink(base)).toBe(false)
  })

  it("disables native theme link, injects layers, hot-swaps, and restores cleanly", () => {
    document.documentElement.setAttribute("data-theme", "gitea-auto")
    document.head.replaceChildren()

    const nativeLink = document.createElement("link")
    nativeLink.rel = "stylesheet"
    nativeLink.href = "/assets/css/theme-gitea-auto.css?v=1"
    document.head.append(nativeLink)

    const baseLink = document.createElement("link")
    baseLink.rel = "stylesheet"
    baseLink.href = "/assets/css/index.css"
    document.head.append(baseLink)

    applyThemePayload(document, {
      themeId: "theme-github-dark",
      colorScheme: "dark",
      themeCss: ":root { --color-body: #0d1117; }",
      overrideCss: ":root { --custom-clone-menu-width: 332px; }",
    })

    expect(nativeLink.disabled).toBe(true)
    expect(nativeLink.getAttribute("data-ggt-disabled")).toBe("true")
    expect(baseLink.disabled).toBeFalsy()
    expect(baseLink.hasAttribute("data-ggt-disabled")).toBe(false)
    expect(document.documentElement.getAttribute("data-theme")).toBe("github-dark")
    expect(document.documentElement.style.colorScheme).toBe("dark")

    const themeStyle = document.getElementById(THEME_STYLE_ID)
    const overrideStyle = document.getElementById(OVERRIDE_STYLE_ID)
    expect(themeStyle?.textContent).toContain("#0d1117")
    expect(overrideStyle?.textContent).toContain("332px")

    // Hot-swap to second theme without duplicating <style> elements
    applyThemePayload(document, {
      themeId: "theme-github-catppuccin-latte",
      colorScheme: "light",
      themeCss: ":root { --color-body: #eff1f5; }",
      overrideCss: "",
    })

    expect(document.querySelectorAll(`#${THEME_STYLE_ID}`)).toHaveLength(1)
    expect(document.querySelectorAll(`#${OVERRIDE_STYLE_ID}`)).toHaveLength(1)
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toContain("#eff1f5")
    expect(document.documentElement.getAttribute("data-theme")).toBe("github-catppuccin-latte")
    expect(document.documentElement.style.colorScheme).toBe("light")

    // Disable and verify full restoration
    applyThemePayload(document, null)
    expect(nativeLink.disabled).toBe(false)
    expect(nativeLink.hasAttribute("data-ggt-disabled")).toBe(false)
    expect(document.getElementById(THEME_STYLE_ID)).toBeNull()
    expect(document.getElementById(OVERRIDE_STYLE_ID)).toBeNull()
    expect(document.documentElement.getAttribute("data-theme")).toBe("gitea-auto")
    expect(document.documentElement.style.colorScheme).toBe("")
  })

  it("keeps Gitea’s stylesheet and theme name when toggling the experimental palette", () => {
    document.documentElement.setAttribute("data-theme", "gitea-auto")
    document.head.innerHTML = '<link rel="stylesheet" href="/assets/css/theme-gitea-auto.css">'
    const link = document.head.querySelector("link")!
    const regular = {
      themeId: "theme-github-dark",
      colorScheme: "dark",
      themeCss: ".repo { width: 1200px; }",
      overrideCss: "",
    } as const

    applyThemePayload(document, regular)
    expect(link.disabled).toBe(true)

    const palette = ":root { --color-body: #0d1117; }"
    applyThemePayload(document, { ...regular, themeCss: palette, keepNativeTheme: true })
    expect(link.disabled).toBe(false)
    expect(link.hasAttribute("data-ggt-disabled")).toBe(false)
    expect(document.documentElement.getAttribute("data-theme")).toBe("gitea-auto")
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toBe(palette)

    applyThemePayload(document, regular)
    expect(link.disabled).toBe(true)
    expect(document.documentElement.getAttribute("data-theme")).toBe("github-dark")
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toBe(regular.themeCss)

    applyThemePayload(document, null)
    expect(link.disabled).toBe(false)
    expect(document.documentElement.getAttribute("data-theme")).toBe("gitea-auto")
  })
})
