// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest"
import { LAYOUT_FIELDS, LAYOUT_PRESETS, buildOverrideCss, computeAccentScale, computeContrastText } from "../src/shared/overrideCss"
import { DEFAULT_LAYOUT, DEFAULT_OVERRIDES } from "../src/shared/storage"

describe("overrideCss", () => {
  it("emits empty string when all defaults are untouched", () => {
    expect(buildOverrideCss(DEFAULT_LAYOUT, DEFAULT_OVERRIDES, true)).toBe("")
  })

  it("emits all 8 upstream --custom-* variables from GitHub preset", () => {
    const css = buildOverrideCss(LAYOUT_PRESETS.github, DEFAULT_OVERRIDES, true)
    for (const field of LAYOUT_FIELDS) {
      expect(css).toContain(field.cssVar)
    }
    expect(css).toContain("--custom-clone-menu-width: 332px;")
    expect(css).toContain("--custom-explore-userlist-columns: 1;")
  })

  it("computes WCAG contrast text and full Gitea tonal + alpha ramp", () => {
    expect(computeContrastText("#facc15")).toBe("#0d1117")
    expect(computeContrastText("#1d4ed8")).toBe("#ffffff")

    const darkScale = computeAccentScale("#4493f8", true)
    expect(darkScale).not.toBeNull()
    expect(darkScale?.["--color-primary"]).toBe("#4493f8")
    expect(darkScale?.["--color-primary-dark-7"]).toBeDefined()
    expect(darkScale?.["--color-primary-light-7"]).toBeDefined()
    expect(darkScale?.["--color-primary-alpha-10"]).toMatch(/^#4493f8[0-9a-f]{2}$/)
    expect(darkScale?.["--color-primary-alpha-90"]).toMatch(/^#4493f8[0-9a-f]{2}$/)
  })

  it("includes accent, border radius, fonts, and custom CSS snippet", () => {
    const css = buildOverrideCss(
      DEFAULT_LAYOUT,
      {
        accentEnabled: true,
        accentColor: "#ec6cb9",
        borderRadiusEnabled: true,
        borderRadiusPx: 8,
        uiFont: '"Inter"',
        codeFont: '"JetBrains Mono"',
        customCss: ".ui.menu { border: none; }",
      },
      false
    )
    expect(css).toContain("--color-primary: #ec6cb9;")
    expect(css).toContain("--border-radius: 8px;")
    expect(css).toContain("--border-radius-medium: 10px;")
    expect(css).toContain('--fonts-override: "Inter";')
    expect(css).toContain('--fonts-monospace: "JetBrains Mono"')
    expect(css).toContain(".ui.menu { border: none; }")
  })
})
