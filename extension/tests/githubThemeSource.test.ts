// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest"
import { fetchGitHubTheme, parseGitHubThemeReference } from "../src/shared/githubThemeSource"
import { exportBackupJson, parseBackupJson, createDefaultState } from "../src/shared/storage"

const repo = "lsd-techno/gitea-theme"
const source = { repository: repo, path: "theme-arc-green-updated.css" }
const release = "https://api.github.com/repos/" + repo + "/releases/latest"
const raw = "https://raw.githubusercontent.com/" + repo + "/refs/tags/v1.27.3/"

function serveFiles(files: Record<string, string>) {
  const request = vi.fn(async (url: string) => {
    if (url === release) return Response.json({ tag_name: "v1.27.3" })
    const body = files[url.slice(raw.length)]
    return new Response(body, { status: url.startsWith(raw) && body !== undefined ? 200 : 404 })
  })
  vi.stubGlobal("fetch", request)
  return request
}

afterEach(() => vi.unstubAllGlobals())

describe("GitHub theme sources", () => {
  it("uses the release tag for the entry and both relative imports, and preserves the source in backups", async () => {
    const request = serveFiles({
      [source.path]: '/* Theme license */\n@import "./chroma/dark.css";\n@import "./codemirror/dark.css";\n:root { --is-dark-theme: true; }',
      "chroma/dark.css": ".chroma { color: red; }",
      "codemirror/dark.css": ".cm-editor { color: blue; }",
    })
    expect(parseGitHubThemeReference(`https://github.com/${repo}/`, source.path)).toEqual(source)

    const theme = await fetchGitHubTheme(source)
    expect(theme?.githubSource).toEqual({ ...source, tag: "v1.27.3" })
    expect(theme?.css).toContain("/* Theme license */")
    expect(theme?.css).toContain(".chroma")
    expect(theme?.css).toContain(".cm-editor")
    expect(theme?.css).not.toContain("@import")
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      release, raw + source.path, raw + "codemirror/dark.css", raw + "chroma/dark.css",
    ])

    const state = createDefaultState()
    state.customThemes[theme!.id] = theme!
    expect(parseBackupJson(exportBackupJson(state)).customThemes[theme!.id].githubSource).toEqual(theme!.githubSource)
  })

  it("skips downloading an installed release", async () => {
    const request = serveFiles({})
    expect(await fetchGitHubTheme({ ...source, tag: "v1.27.3" })).toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it("loads no files outside the selected release and reports missing dependencies", async () => {
    const request = serveFiles({ [source.path]: '@import "../other.css";' })
    await expect(fetchGitHubTheme(source)).rejects.toThrow("leaves the repository release")
    expect(request).toHaveBeenCalledTimes(2)
    serveFiles({ [source.path]: '@import "./missing.css";' })
    await expect(fetchGitHubTheme(source)).rejects.toThrow("404")
  })

  it("asks for concrete theme files when given a light and dark wrapper", async () => {
    serveFiles({
      [source.path]: '@import "./light.css" (prefers-color-scheme: light);\n@import "./dark.css" (prefers-color-scheme: dark);',
    })
    await expect(fetchGitHubTheme(source)).rejects.toThrow("Choose a concrete light or dark CSS file")
  })
})
