// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto"
import fs from "node:fs"

const root = new URL("../", import.meta.url)
const manifest = JSON.parse(fs.readFileSync(new URL("manifest.json", root), "utf8"))
const gecko = manifest.browser_specific_settings.gecko
const version = manifest.version
const tag = `addon-v${version}`
if (process.env.RELEASE_TAG !== tag || !/^\d+\.\d+\.\d+$/.test(version)) {
  throw new Error(`The Firefox release tag must match the add-on version (${tag}).`)
}

const filename = `gitea-github-theme-firefox-${version}-signed.xpi`
const xpi = fs.readFileSync(new URL(`artifacts/${filename}`, root))
const hash = createHash("sha256").update(xpi).digest("hex")
const update = {
  version,
  update_link: `https://github.com/mellnDE/gitea-github-theme-firefox/releases/download/${tag}/${filename}`,
  update_hash: `sha256:${hash}`,
  applications: { gecko: { strict_min_version: gecko.strict_min_version } },
}
const document = { addons: { [gecko.id]: { updates: [update] } } }
fs.writeFileSync(new URL("artifacts/addon-updates.json", root), JSON.stringify(document, null, 2) + "\n")
