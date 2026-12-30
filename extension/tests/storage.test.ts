// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest"
import {
  createDefaultState,
  exportBackupJson,
  mergeWithDefaults,
  normalizeInstanceOrigin,
  parseBackupJson,
  resolveEffectiveThemeForHost,
} from "../src/shared/storage"

describe("storage", () => {
  const bundled = new Set(["theme-github-light", "theme-github-dark", "theme-github-catppuccin-mocha"])

  it("defaults the experimental theme to off and preserves it in backups", () => {
    expect(createDefaultState().experimentalGithubTheme).toBe(false)
    expect(mergeWithDefaults({}).experimentalGithubTheme).toBe(false)
    expect(mergeWithDefaults({ experimentalGithubTheme: "true" }).experimentalGithubTheme).toBe(false)

    const state = { ...createDefaultState(), experimentalGithubTheme: true }
    expect(parseBackupJson(exportBackupJson(state))).toEqual(state)
  })

  it("resolves auto mode using prefersDark and falls back when custom theme is missing", () => {
    const state = createDefaultState()
    expect(resolveEffectiveThemeForHost(state, "gitea.com", true, bundled).themeId).toBe("theme-github-dark")
    expect(resolveEffectiveThemeForHost(state, "gitea.com", false, bundled).themeId).toBe("theme-github-light")

    state.mode = "single"
    state.activeThemeId = "custom-deleted"
    const fallback = resolveEffectiveThemeForHost(state, "gitea.com", true, bundled)
    expect(fallback.themeId).toBe("theme-github-dark")
    expect(fallback.reason).toBe("fallback-missing-theme")
  })

  it("respects global disable and per-site overrides", () => {
    const state = createDefaultState()
    state.sites["git.example.com"] = {
      hostname: "git.example.com",
      origin: "https://git.example.com",
      builtIn: false,
      enabled: true,
      overrideTheme: true,
      mode: "single",
      activeThemeId: "theme-github-catppuccin-mocha",
    }

    expect(resolveEffectiveThemeForHost(state, "git.example.com", false, bundled).themeId).toBe(
      "theme-github-catppuccin-mocha"
    )

    state.sites["git.example.com"].enabled = false
    expect(resolveEffectiveThemeForHost(state, "git.example.com", false, bundled).active).toBe(false)

    state.enabled = false
    expect(resolveEffectiveThemeForHost(state, "gitea.com", true, bundled).active).toBe(false)
  })

  it("validates and normalizes custom instance origins", () => {
    expect(normalizeInstanceOrigin("codeberg.org")).toEqual({
      hostname: "codeberg.org",
      origin: "https://codeberg.org",
      matchPattern: "https://codeberg.org/*",
    })
    expect(normalizeInstanceOrigin("http://localhost:3000/org/repo")).toEqual({
      hostname: "localhost",
      origin: "http://localhost:3000",
      matchPattern: "http://localhost:3000/*",
    })
    expect(normalizeInstanceOrigin("javascript:alert(1)")).toBeNull()
    expect(normalizeInstanceOrigin("file:///etc/passwd")).toBeNull()
    expect(normalizeInstanceOrigin("   ")).toBeNull()
  })

  it("round-trips JSON backups and rejects malformed payloads", () => {
    const state = createDefaultState()
    state.overrides.accentEnabled = true
    state.overrides.accentColor = "#cba6f7"
    state.customThemes["custom-test"] = {
      id: "custom-test",
      name: "Test",
      colorScheme: "dark",
      css: ":root { --color-primary: #cba6f7; }",
      swatches: {
        body: "#1e1e2e",
        surface: "#181825",
        nav: "#11111b",
        primary: "#cba6f7",
        text: "#cdd6f4",
      },
      importedAt: "2026-12-26T00:00:00.000Z",
      warnings: [],
    }

    const exported = exportBackupJson(state)
    const restored = parseBackupJson(exported)
    expect(restored.overrides.accentColor).toBe("#cba6f7")
    expect(restored.customThemes["custom-test"].name).toBe("Test")

    expect(() => parseBackupJson("{bad json")).toThrow()
    expect(() => parseBackupJson(JSON.stringify({ format: "other", schemaVersion: 1 }))).toThrow()
  })
})
