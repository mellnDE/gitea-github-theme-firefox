// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest"
import { parseGiteaThemeCss, resolveMultiFileImport } from "../src/shared/themeParser"

describe("themeParser", () => {
  it("parses quoted gitea-theme-meta-info and extracts swatches with var() aliases", () => {
    const css = `
      gitea-theme-meta-info {
        --theme-display-name: "Catppuccin Mocha";
        --theme-color-scheme: "dark";
      }
      :root {
        --color-body: #1e1e2e;
        --color-box-header: #181825;
        --color-box-body: var(--color-body);
        --color-nav-bg: #11111b;
        --color-primary: #cba6f7;
        --color-text: #cdd6f4;
      }
    `
    const res = parseGiteaThemeCss(css, "fallback.css")
    expect(res.name).toBe("Catppuccin Mocha")
    expect(res.colorScheme).toBe("dark")
    expect(res.isAutoWrapper).toBe(false)
    expect(res.swatches).toEqual({
      body: "#1e1e2e",
      surface: "#181825",
      nav: "#11111b",
      primary: "#cba6f7",
      text: "#cdd6f4",
    })
    expect(res.warnings).toHaveLength(0)
  })

  it("parses unquoted minified gitea-theme-meta-info", () => {
    const css = `gitea-theme-meta-info{--theme-color-scheme:light;--theme-display-name:GitHub Default Light}:root{--color-body:#fff;--color-primary:#0969da}`
    const res = parseGiteaThemeCss(css, "theme-github-light.css")
    expect(res.name).toBe("GitHub Default Light")
    expect(res.colorScheme).toBe("light")
    expect(res.swatches.body).toBe("#fff")
    expect(res.swatches.primary).toBe("#0969da")
  })

  it("infers light/dark scheme from body luminance when meta is missing", () => {
    const light = parseGiteaThemeCss(`:root { --color-body: #fdfdfd; }`, "theme-snow.css")
    expect(light.colorScheme).toBe("light")
    expect(light.name).toBe("Snow")

    const dark = parseGiteaThemeCss(`:root { --color-body: #101418; }`, "theme-night.css")
    expect(dark.colorScheme).toBe("dark")
  })

  it("strips remote @import URLs and warns on unresolved relative @import", () => {
    const css = `
      @import url("https://cdn.example.com/evil.css");
      @import "./base-colors.css";
      :root { --color-primary: #ff6600; }
    `
    const res = parseGiteaThemeCss(css, "theme-combo.css")
    expect(res.css).not.toContain('url("https://cdn.example.com/evil.css")')
    expect(res.css).toContain("stripped remote import")
    expect(res.relativeImports).toEqual(["./base-colors.css"])
    expect(res.warnings.length).toBe(2)
  })

  it("inlines sibling CSS imports and detects auto Light+Dark wrappers in multi-file uploads", () => {
    const result = resolveMultiFileImport([
      {
        name: "theme-my-auto.css",
        content: `
          @import "./theme-my-light.css" (prefers-color-scheme: light);
          @import "./theme-my-dark.css" (prefers-color-scheme: dark);
          gitea-theme-meta-info {
            --theme-display-name: "My Auto";
            --theme-color-scheme: "auto";
          }
        `,
      },
      {
        name: "shared-vars.css",
        content: `:root { --shared-accent: #10b981; }`,
      },
      {
        name: "theme-my-light.css",
        content: `@import "./shared-vars.css";\n:root { --color-body: #f8fafc; --color-primary: #10b981; }`,
      },
      {
        name: "theme-my-dark.css",
        content: `:root { --is-dark-theme: true; --color-body: #0f172a; --color-primary: #34d399; }`,
      },
    ])

    expect(result.autoPairs).toHaveLength(1)
    expect(result.autoPairs[0].name).toBe("My Auto")

    const light = result.themes.find(t => t.id === result.autoPairs[0].lightThemeId)
    const dark = result.themes.find(t => t.id === result.autoPairs[0].darkThemeId)
    expect(light?.css).toContain("--shared-accent: #10b981")
    expect(light?.colorScheme).toBe("light")
    expect(dark?.colorScheme).toBe("dark")
  })
})
