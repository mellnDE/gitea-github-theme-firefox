// SPDX-License-Identifier: Apache-2.0
// Signs extension/dist/ via Mozilla AMO (web-ext sign) using AMO_JWT_ISSUER & AMO_JWT_SECRET.

import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const extRoot = path.resolve(__dirname, "..")
const distDir = path.join(extRoot, "dist")
const artifactsDir = path.join(extRoot, "artifacts")
const signedDir = path.join(artifactsDir, "signed")
const manifestPath = path.join(distDir, "manifest.json")

const apiKey = (process.env.AMO_JWT_ISSUER || process.env.WEB_EXT_API_KEY || "").trim()
const apiSecret = (process.env.AMO_JWT_SECRET || process.env.WEB_EXT_API_SECRET || "").trim()
const channel = (process.env.AMO_CHANNEL || "unlisted").trim()

if (!apiKey || !apiSecret) {
  console.error(
    "[sign-addon] Missing Mozilla AMO credentials. Set AMO_JWT_ISSUER and AMO_JWT_SECRET in the environment."
  )
  process.exit(1)
}

if (channel !== "unlisted" && channel !== "listed") {
  console.error(`[sign-addon] Invalid AMO_CHANNEL "${channel}". Expected "unlisted" or "listed".`)
  process.exit(1)
}

if (!fs.existsSync(manifestPath)) {
  console.error("[sign-addon] Missing extension/dist/manifest.json. Run `npm run build` first.")
  process.exit(1)
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"))

fs.rmSync(signedDir, { recursive: true, force: true })
fs.mkdirSync(signedDir, { recursive: true })

const webExtBin = path.join(extRoot, "node_modules", ".bin", "web-ext")
const result = spawnSync(
  webExtBin,
  [
    "sign",
    "--channel",
    channel,
    "--source-dir",
    distDir,
    "--artifacts-dir",
    signedDir,
    "--approval-timeout",
    "300000",
    "--no-input",
  ],
  {
    cwd: extRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      WEB_EXT_API_KEY: apiKey,
      WEB_EXT_API_SECRET: apiSecret,
    },
  }
)

if (result.status !== 0) {
  fs.rmSync(signedDir, { recursive: true, force: true })
  process.exit(result.status ?? 1)
}

const signedFiles = fs.readdirSync(signedDir).filter(f => f.endsWith(".xpi"))
if (signedFiles.length === 0) {
  fs.rmSync(signedDir, { recursive: true, force: true })
  console.error("[sign-addon] web-ext sign finished without producing a signed .xpi file.")
  process.exit(1)
}

const srcXpi = path.join(signedDir, signedFiles[0])
const destXpi = path.join(artifactsDir, `gitea-github-theme-firefox-${manifest.version}-signed.xpi`)
fs.copyFileSync(srcXpi, destXpi)

const unsignedXpi = path.join(artifactsDir, `gitea-github-theme-firefox-${manifest.version}.xpi`)
if (fs.existsSync(unsignedXpi)) {
  fs.rmSync(unsignedXpi)
}

fs.rmSync(signedDir, { recursive: true, force: true })
console.log(`[sign-addon] Saved Mozilla-signed add-on to ${destXpi}`)
