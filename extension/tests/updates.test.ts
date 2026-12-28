// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest"
import { findUpdate, readUpdateCache } from "../src/shared/updates"

function release(version: string, changes = {}) {
  const tag = `addon-v${version}`
  const url = `https://github.com/mellnDE/gitea-github-theme-firefox/releases/download/${tag}/gitea-github-theme-firefox-${version}-signed.xpi`
  return {
    tag_name: tag,
    draft: false,
    prerelease: false,
    assets: [{ browser_download_url: url }],
    ...changes,
  }
}

describe("Firefox release updates", () => {
  it("finds the numerically newest eligible add-on release even when GitHub lists it out of order", () => {
    const newest = release("1.10.0")
    const releases = [release("1.2.0"), newest, release("9.0.0", { draft: true }),
      release("8.0.0", { prerelease: true }), release("28.5.0", { tag_name: "v28.5.0" })]
    expect(findUpdate(releases, "1.1.1")).toEqual({
      version: "1.10.0",
      url: "https://github.com/mellnDE/gitea-github-theme-firefox/releases/tag/addon-v1.10.0#assets",
    })
  })

  it("ignores older releases, unsigned packages, and assets outside the official repository", () => {
    expect(findUpdate([
      release("1.1.0"),
      release("1.2.0", { assets: [{ browser_download_url: "https://example.com/addon-signed.xpi" }] }),
      release("1.3.0", { assets: [{ browser_download_url: release("1.3.0").assets[0].browser_download_url.replace("-signed", "") }] }),
    ], "1.1.1")).toBeNull()
  })

  it("uses a recent cache only for the current installed version and official assets", () => {
    const update = findUpdate([release("1.2.0")], "1.1.1")!
    const entry = { installed: "1.1.1", checkedAt: 100, update }
    expect(readUpdateCache(entry, "1.1.1", 101)).toEqual(update)
    expect(readUpdateCache(entry, "1.2.0", 101)).toBeUndefined()
    expect(readUpdateCache(entry, "1.1.1", 100 + 6 * 60 * 60 * 1_000)).toBeUndefined()
    expect(readUpdateCache({ ...entry, update: { ...update, url: "https://example.com/addon.xpi" } }, "1.1.1", 101)).toBeUndefined()
  })
})
