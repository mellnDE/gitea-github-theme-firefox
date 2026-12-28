// SPDX-License-Identifier: Apache-2.0
// Signs extension/dist/ via Mozilla AMO (web-ext sign) using AMO_JWT_ISSUER & AMO_JWT_SECRET.

import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"
import JSZip from "jszip"
import Client, { JwtApiAuth } from "web-ext/util/submit-addon"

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

const approvalTimeout = 900_000

async function getPreviouslySubmittedXpi() {
  const addonId = manifest.browser_specific_settings.gecko.id
  const baseUrl = new URL("https://addons.mozilla.org/api/v5/")
  const versionUrl = new URL(
    `addons/addon/${encodeURIComponent(addonId)}/versions/${encodeURIComponent(manifest.version)}/`,
    baseUrl
  )
  const client = new Client({
    apiAuth: new JwtApiAuth({ apiKey, apiSecret }),
    baseUrl,
    approvalCheckTimeout: approvalTimeout,
    approvalCheckInterval: 10_000,
    downloadDir: signedDir,
  })
  const response = await client.fetch(versionUrl, "GET")
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`AMO version lookup returned HTTP ${response.status}.`)
  const version = await response.json()
  if (version.version !== manifest.version || version.channel !== channel || version.is_disabled) {
    throw new Error("The existing AMO version does not match the requested release or is disabled.")
  }
  if (version.file.status === "disabled") throw new Error("Mozilla disabled or rejected this submission. Check the AMO developer dashboard.")
  const message = `Resuming AMO submission for ${manifest.version} (status: ${version.file.status}).`
  console.log(`${process.env.GITHUB_ACTIONS ? "::notice::" : "[sign-addon] "}${message}`)
  const fileUrl = new URL(version.file.status === "public"
    ? version.file.url
    : await client.waitForApproval(addonId, version.id, version.edit_url))
  if (fileUrl.origin !== baseUrl.origin) throw new Error("Unexpected AMO download URL.")
  const { downloadedFiles } = await client.downloadSignedFile(fileUrl, addonId)
  return path.join(signedDir, downloadedFiles[0])
}

async function verifyContents(xpi) {
  const archive = await JSZip.loadAsync(fs.readFileSync(xpi))
  const expected = new Set(
    fs.readdirSync(distDir, { recursive: true })
      .filter(file => fs.statSync(path.join(distDir, file)).isFile())
      .map(file => file.split(path.sep).join("/"))
      .filter(file => file !== ".amo-upload-uuid")
  )
  const entries = Object.values(archive.files).filter(file => !file.dir)
  if (!entries.some(file => /^META-INF\/(mozilla\.rsa|cose\.sig)$/i.test(file.name))) {
    throw new Error("The downloaded XPI has no Mozilla signature.")
  }
  for (const entry of entries) {
    if (entry.name.startsWith("META-INF/")) continue
    if (!expected.delete(entry.name)) throw new Error(`The submitted XPI contains an unexpected file: ${entry.name}.`)
    const submitted = await entry.async("nodebuffer")
    const built = fs.readFileSync(path.join(distDir, entry.name))
    if (submitted.equals(built)) continue
    // web-ext can reformat the extension manifest before submitting it.
    if (entry.name === "manifest.json" && isDeepStrictEqual(JSON.parse(submitted), JSON.parse(built))) continue
    if (entry.name === "themes/manifest.json") {
      // The catalog embeds a build timestamp, which can differ on a signing retry.
      const { generatedAt: ignoredSubmissionTime, ...submittedCatalog } = JSON.parse(submitted)
      const { generatedAt: ignoredBuildTime, ...builtCatalog } = JSON.parse(built)
      if (isDeepStrictEqual(submittedCatalog, builtCatalog)) continue
    }
    throw new Error(`The submitted XPI differs from the current build in ${entry.name}. Use a new version for different add-on contents.`)
  }
  if (expected.size) throw new Error("The submitted XPI is missing files from the current build.")
}

async function sign() {
  const existing = await getPreviouslySubmittedXpi()
  if (existing) return existing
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
      String(approvalTimeout),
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
  if (result.status !== 0) throw new Error(`Mozilla signing exited with status ${result.status ?? 1}.`)
  const signedFiles = fs.readdirSync(signedDir).filter(file => file.endsWith(".xpi"))
  if (signedFiles.length !== 1) throw new Error("Mozilla signing did not produce exactly one signed XPI.")
  return path.join(signedDir, signedFiles[0])
}

try {
  const srcXpi = await sign()
  await verifyContents(srcXpi)
  const destXpi = path.join(artifactsDir, `gitea-github-theme-firefox-${manifest.version}-signed.xpi`)
  fs.copyFileSync(srcXpi, destXpi)

  const unsignedXpi = path.join(artifactsDir, `gitea-github-theme-firefox-${manifest.version}.xpi`)
  fs.rmSync(unsignedXpi, { force: true })
  console.log(`[sign-addon] Saved Mozilla-signed add-on to ${destXpi}`)
} catch (error) {
  const message = error.message.replace(/\s+/g, " ")
  console.error(`${process.env.GITHUB_ACTIONS ? "::error::" : "[sign-addon] "}${message}`)
  process.exitCode = 1
} finally {
  fs.rmSync(signedDir, { recursive: true, force: true })
}
