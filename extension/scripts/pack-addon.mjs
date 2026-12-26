// SPDX-License-Identifier: Apache-2.0
// Packages extension/dist/ into .zip and .xpi artifacts using web-ext.

import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const extRoot = path.resolve(__dirname, "..")
const distDir = path.join(extRoot, "dist")
const artifactsDir = path.join(extRoot, "artifacts")
const manifest = JSON.parse(fs.readFileSync(path.join(extRoot, "manifest.json"), "utf8"))

fs.rmSync(artifactsDir, { recursive: true, force: true })
fs.mkdirSync(artifactsDir, { recursive: true })

const webExtBin = path.join(extRoot, "node_modules", ".bin", "web-ext")
const result = spawnSync(
  webExtBin,
  ["build", "--source-dir", distDir, "--artifacts-dir", artifactsDir, "--overwrite-dest"],
  { cwd: extRoot, stdio: "inherit" }
)

if (result.status !== 0) {
  process.exit(result.status ?? 1)
}

const zipFiles = fs.readdirSync(artifactsDir).filter(f => f.endsWith(".zip"))
if (zipFiles.length === 0) {
  console.error("[pack-addon] web-ext did not produce a .zip artifact.")
  process.exit(1)
}

const zipPath = path.join(artifactsDir, zipFiles[0])
const xpiName = `gitea-github-theme-firefox-${manifest.version}.xpi`
const xpiPath = path.join(artifactsDir, xpiName)
fs.copyFileSync(zipPath, xpiPath)

console.log(`[pack-addon] Created ${zipPath}`)
console.log(`[pack-addon] Created ${xpiPath}`)
