// SPDX-License-Identifier: Apache-2.0
// Bundles extension TypeScript entry points via esbuild and copies static assets into extension/dist/.

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import esbuild from "esbuild"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const extRoot = path.resolve(__dirname, "..")
const distDir = path.join(extRoot, "dist")

async function main() {
  fs.mkdirSync(distDir, { recursive: true })
  fs.mkdirSync(path.join(distDir, "icons"), { recursive: true })

  const common = {
    bundle: true,
    minify: false, // Keep readable for AMO review without requiring separate source upload
    sourcemap: false,
    target: ["firefox140"],
    loader: { ".png": "dataurl" },
    logLevel: "info",
  }

  await Promise.all([
    esbuild.build({
      ...common,
      entryPoints: [path.join(extRoot, "src/content.ts")],
      outfile: path.join(distDir, "content.js"),
      format: "iife",
    }),
    esbuild.build({
      ...common,
      entryPoints: [path.join(extRoot, "src/background.ts")],
      outfile: path.join(distDir, "background.js"),
      format: "esm",
    }),
    esbuild.build({
      ...common,
      entryPoints: [path.join(extRoot, "src/popup/popup.ts")],
      outfile: path.join(distDir, "popup.js"),
      format: "iife",
    }),
    esbuild.build({
      ...common,
      entryPoints: [path.join(extRoot, "src/options/options.ts")],
      outfile: path.join(distDir, "options.js"),
      format: "iife",
    }),
  ])

  const copies = [
    ["manifest.json", "manifest.json"],
    ["public/licenses/gitgud-icon.txt", "licenses/gitgud-icon.txt"],
    ["src/popup/popup.html", "popup.html"],
    ["src/popup/popup.css", "popup.css"],
    ["src/options/options.html", "options.html"],
    ["src/options/options.css", "options.css"],
    ["public/icons/icon-48.png", "icons/icon-48.png"],
    ["public/icons/icon-96.png", "icons/icon-96.png"],
    ["public/icons/icon-128.png", "icons/icon-128.png"],
  ]

  for (const [srcRel, destRel] of copies) {
    const srcPath = path.join(extRoot, srcRel)
    const destPath = path.join(distDir, destRel)
    fs.mkdirSync(path.dirname(destPath), { recursive: true })
    fs.copyFileSync(srcPath, destPath)
  }

  console.log("[build-addon] Extension built cleanly into extension/dist/.")
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
