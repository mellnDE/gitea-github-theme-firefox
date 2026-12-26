// SPDX-License-Identifier: Apache-2.0
// Generates the personalization override CSS layer (--custom-* layout vars, primary ramp, radius, fonts, custom CSS).

import type { LayoutSettings, StyleOverrides } from "./types"

export interface LayoutFieldMeta {
  key: keyof LayoutSettings
  cssVar: string
  label: string
  description: string
  unit: "px" | "cols"
  min: number
  max: number
  step: number
  defaultHint: string
}

export const LAYOUT_FIELDS: LayoutFieldMeta[] = [
  {
    key: "branchMenuWidth",
    cssVar: "--custom-branch-menu-width",
    label: "Branch Menu Width",
    description: "Width of the branch / tag selector dropdown.",
    unit: "px",
    min: 200,
    max: 640,
    step: 4,
    defaultHint: "Default: 320px",
  },
  {
    key: "cloneMenuWidth",
    cssVar: "--custom-clone-menu-width",
    label: "Clone Menu Width",
    description: "Width of the repository Clone dropdown panel.",
    unit: "px",
    min: 150,
    max: 450,
    step: 4,
    defaultHint: "GitHub: 332px · Gitea: auto",
  },
  {
    key: "userMenuWidth",
    cssVar: "--custom-user-menu-width",
    label: "User Menu Width",
    description: "Width of the top-right account menu dropdown.",
    unit: "px",
    min: 160,
    max: 360,
    step: 4,
    defaultHint: "Default: 192px · GitHub: 200px",
  },
  {
    key: "exploreRepolistColumns",
    cssVar: "--custom-explore-repolist-columns",
    label: "Explore Repo Columns",
    description: "Columns in the Explore repositories grid.",
    unit: "cols",
    min: 1,
    max: 4,
    step: 1,
    defaultHint: "Default: 2",
  },
  {
    key: "exploreUserlistColumns",
    cssVar: "--custom-explore-userlist-columns",
    label: "Explore User / Org Columns",
    description: "Columns in the Explore users & organizations grid.",
    unit: "cols",
    min: 1,
    max: 4,
    step: 1,
    defaultHint: "Default: 3 · GitHub: 1",
  },
  {
    key: "userRepolistColumns",
    cssVar: "--custom-user-repolist-columns",
    label: "User Profile Repo Columns",
    description: "Columns for repositories on a user profile.",
    unit: "cols",
    min: 1,
    max: 4,
    step: 1,
    defaultHint: "Default: 2",
  },
  {
    key: "orgRepolistColumns",
    cssVar: "--custom-org-repolist-columns",
    label: "Organization Repo Columns",
    description: "Columns for repositories on an organization page.",
    unit: "cols",
    min: 1,
    max: 4,
    step: 1,
    defaultHint: "Default: 1",
  },
  {
    key: "orgUserlistColumns",
    cssVar: "--custom-org-userlist-columns",
    label: "Organization Member Columns",
    description: "Columns for members on an organization page.",
    unit: "cols",
    min: 1,
    max: 4,
    step: 1,
    defaultHint: "Default: 2 · GitHub: 1",
  },
]

export const LAYOUT_PRESETS: Record<"default" | "github" | "compact", LayoutSettings> = {
  default: {
    branchMenuWidth: null,
    cloneMenuWidth: null,
    userMenuWidth: null,
    exploreRepolistColumns: null,
    exploreUserlistColumns: null,
    userRepolistColumns: null,
    orgRepolistColumns: null,
    orgUserlistColumns: null,
  },
  github: {
    branchMenuWidth: 320,
    cloneMenuWidth: 332,
    userMenuWidth: 200,
    exploreRepolistColumns: 2,
    exploreUserlistColumns: 1,
    userRepolistColumns: 2,
    orgRepolistColumns: 1,
    orgUserlistColumns: 1,
  },
  compact: {
    branchMenuWidth: 280,
    cloneMenuWidth: 220,
    userMenuWidth: 192,
    exploreRepolistColumns: 2,
    exploreUserlistColumns: 3,
    userRepolistColumns: 2,
    orgRepolistColumns: 2,
    orgUserlistColumns: 2,
  },
}

type Rgb = [number, number, number]

function parseHex(hex: string): Rgb | null {
  const clean = hex.trim().replace(/^#/, "")
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null
  const num = parseInt(clean, 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function toHex([r, g, b]: Rgb): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
  return `#${[clamp(r), clamp(g), clamp(b)].map(v => v.toString(16).padStart(2, "0")).join("")}`
}

function mixRgb(base: Rgb, target: Rgb, amount: number): Rgb {
  return [
    base[0] + (target[0] - base[0]) * amount,
    base[1] + (target[1] - base[1]) * amount,
    base[2] + (target[2] - base[2]) * amount,
  ]
}

function luminance([r, g, b]: Rgb): number {
  const ch = [r, g, b].map(v => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}

export function computeContrastText(hex: string): "#ffffff" | "#0d1117" {
  const rgb = parseHex(hex)
  if (!rgb) return "#ffffff"
  return luminance(rgb) > 0.45 ? "#0d1117" : "#ffffff"
}

export function computeAccentScale(hex: string, isDark: boolean): Record<string, string> | null {
  const base = parseHex(hex)
  if (!base) return null

  const normalized = toHex(base)
  const white: Rgb = [255, 255, 255]
  const black: Rgb = [13, 17, 23]
  const steps = [0.12, 0.24, 0.36, 0.48, 0.62, 0.76, 0.88]

  const out: Record<string, string> = {
    "--color-primary": normalized,
    "--color-primary-contrast": computeContrastText(normalized),
    "--color-accent": normalized,
    "accent-color": normalized,
  }

  if (isDark) {
    // Match Gitea dark-theme naming convention: dark-* lightens, light-* darkens
    steps.forEach((amount, idx) => {
      out[`--color-primary-dark-${idx + 1}`] = toHex(mixRgb(base, white, amount))
      out[`--color-primary-light-${idx + 1}`] = toHex(mixRgb(base, black, amount))
    })
    out["--color-primary-hover"] = toHex(mixRgb(base, white, 0.14))
    out["--color-primary-active"] = toHex(mixRgb(base, white, 0.24))
  } else {
    steps.forEach((amount, idx) => {
      out[`--color-primary-dark-${idx + 1}`] = toHex(mixRgb(base, black, amount))
      out[`--color-primary-light-${idx + 1}`] = toHex(mixRgb(base, white, amount))
    })
    out["--color-primary-hover"] = toHex(mixRgb(base, black, 0.12))
    out["--color-primary-active"] = toHex(mixRgb(base, black, 0.22))
  }

  for (let pct = 10; pct <= 90; pct += 10) {
    const alphaHex = Math.round((pct / 100) * 255)
      .toString(16)
      .padStart(2, "0")
    out[`--color-primary-alpha-${pct}`] = `${normalized}${alphaHex}`
  }

  return out
}

export function buildOverrideCss(
  layout: LayoutSettings,
  overrides: StyleOverrides,
  isDark: boolean
): string {
  const decls: string[] = []

  for (const field of LAYOUT_FIELDS) {
    const val = layout[field.key]
    if (typeof val === "number" && Number.isFinite(val)) {
      const cssVal = field.unit === "px" ? `${val}px` : `${val}`
      decls.push(`  ${field.cssVar}: ${cssVal};`)
    }
  }

  if (overrides.accentEnabled && overrides.accentColor) {
    const scale = computeAccentScale(overrides.accentColor, isDark)
    if (scale) {
      for (const [prop, val] of Object.entries(scale)) {
        decls.push(`  ${prop}: ${val};`)
      }
    }
  }

  if (overrides.borderRadiusEnabled && Number.isFinite(overrides.borderRadiusPx)) {
    const r = Math.max(0, Math.min(16, Math.round(overrides.borderRadiusPx)))
    decls.push(`  --border-radius: ${r}px;`)
    decls.push(`  --border-radius-medium: ${Math.min(20, r + 2)}px;`)
  }

  const uiFont = overrides.uiFont.trim().replace(/[;{}]/g, "")
  if (uiFont) {
    decls.push(`  --fonts-override: ${uiFont};`)
    decls.push(
      `  --fonts-regular: ${uiFont}, var(--fonts-proportional), "Noto Sans", "Liberation Sans", sans-serif;`
    )
  }

  const codeFont = overrides.codeFont.trim().replace(/[;{}]/g, "")
  if (codeFont) {
    decls.push(
      `  --fonts-monospace: ${codeFont}, ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;`
    )
  }

  const blocks: string[] = []
  if (decls.length > 0) {
    blocks.push(`:root {\n${decls.join("\n")}\n}`)
  }

  const customCss = overrides.customCss.trim()
  if (customCss) {
    blocks.push(`/* User Custom CSS */\n${customCss}`)
  }

  return blocks.join("\n\n")
}
