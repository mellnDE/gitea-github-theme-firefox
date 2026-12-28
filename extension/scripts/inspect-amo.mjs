// SPDX-License-Identifier: Apache-2.0
import fs from "node:fs"
import Client, { JwtApiAuth } from "web-ext/util/submit-addon"

const version = process.env.AMO_VERSION ?? ""
const apiKey = process.env.AMO_JWT_ISSUER
const apiSecret = process.env.AMO_JWT_SECRET
if (!/^\d+\.\d+\.\d+$/.test(version) || !apiKey || !apiSecret) {
  throw new Error("Provide an add-on version and configure the Mozilla signing credentials.")
}

const manifest = JSON.parse(fs.readFileSync(new URL("../manifest.json", import.meta.url), "utf8"))
const id = encodeURIComponent(manifest.browser_specific_settings.gecko.id)
const baseUrl = new URL("https://addons.mozilla.org/api/v5/")
const client = new Client({ apiAuth: new JwtApiAuth({ apiKey, apiSecret }), baseUrl })
const url = new URL(`addons/addon/${id}/versions/${version}/`, baseUrl)
const response = await client.fetch(url, "GET")
if (response.status === 404) {
  console.log(`::notice::Mozilla has no submission for version ${version}.`)
} else if (response.ok) {
  const submitted = await response.json()
  console.log(`::notice::Mozilla already has version ${version} (status: ${submitted.file.status}).`)
} else {
  console.log(`::error::Mozilla returned HTTP ${response.status} for the version lookup.`)
  process.exitCode = 1
}
