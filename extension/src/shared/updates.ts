// SPDX-License-Identifier: Apache-2.0

const repository = "mellnDE/gitea-github-theme-firefox"
const releases = `https://api.github.com/repos/${repository}/releases?per_page=30`
const versionPattern = /^\d+\.\d+\.\d+$/
export const updateCacheKey = "firefox-addon-update-v1"
const cacheLifetime = 6 * 60 * 60 * 1000

export interface AvailableUpdate {
  version: string
  url: string
}

export function compareVersions(left: string, right: string): number {
  const b = right.split(".").map(Number)
  return left.split(".").map(Number).reduce((result, part, index) => result || part - b[index], 0)
}

function xpiUrl(version: string): string {
  return `https://github.com/${repository}/releases/download/addon-v${version}/gitea-github-theme-firefox-${version}-signed.xpi`
}

function releaseUrl(version: string): string {
  return `https://github.com/${repository}/releases/tag/addon-v${version}#assets`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

export function findUpdate(value: unknown, installed: string): AvailableUpdate | null {
  if (!Array.isArray(value)) throw new Error("Unexpected GitHub release response")
  if (!versionPattern.test(installed)) return null

  let newest: AvailableUpdate | null = null
  for (const release of value) {
    if (!isRecord(release) || release.draft !== false || release.prerelease !== false) continue
    const version = /^addon-v(\d+\.\d+\.\d+)$/.exec(String(release.tag_name))?.[1]
    if (!version || compareVersions(version, newest?.version ?? installed) <= 0) continue
    const signedAsset = xpiUrl(version)
    if (!Array.isArray(release.assets) ||
        !release.assets.some(asset => isRecord(asset) && asset.browser_download_url === signedAsset)) continue
    newest = { version, url: releaseUrl(version) }
  }
  return newest
}

export function readUpdateCache(value: unknown, installed: string, now: number): AvailableUpdate | null | undefined {
  if (!isRecord(value) || value.installed !== installed || typeof value.checkedAt !== "number" ||
      value.checkedAt > now || now - value.checkedAt >= cacheLifetime) return undefined

  if (value.update === null) return null
  const update = value.update
  if (!isRecord(update) || typeof update.version !== "string" ||
      !versionPattern.test(installed) || !versionPattern.test(update.version) ||
      compareVersions(update.version, installed) <= 0 || update.url !== releaseUrl(update.version)) {
    return undefined
  }
  return { version: update.version, url: update.url }
}

export async function fetchUpdate(installed: string): Promise<AvailableUpdate | null> {
  const response = await fetch(releases, {
    credentials: "omit",
    signal: AbortSignal.timeout(8_000),
  })
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}`)
  return findUpdate(await response.json(), installed)
}
