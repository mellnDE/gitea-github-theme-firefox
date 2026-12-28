// @vitest-environment jsdom
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest"
import { installGitGudLinks } from "../src/shared/gitgud"

const https = "https://forge.example/gitea/team/my-repo.git"
const ssh = "ssh://git@git.example:2222/team/my-repo.git"
const link = () => document.querySelector<HTMLAnchorElement>("[data-ggt-gitgud]")

let stop: (() => void) | undefined
afterEach(() => {
  stop?.()
  document.body.replaceChildren()
})

describe("GitGud clone menu", () => {
  it("uses both advertised URLs even with SSH selected", () => {
    document.body.innerHTML = `
      <div class="clone-panel-popup">
        <div class="clone-panel-tab">
          <button class="repo-clone-https" data-link="${https}">HTTPS</button>
          <button class="repo-clone-ssh active" data-link="${ssh}">SSH</button>
        </div>
        <div class="repo-clone-with-apps"><a>VS Code</a></div>
      </div>`
    stop = installGitGudLinks(document)
    const href = new URL(link()!.href)
    expect(href.protocol).toBe("gitgud:")
    expect(href.host).toBe("import")
    expect(href.pathname).toBe("/v1")
    expect(href.searchParams.get("fetch")).toBe(https)
    expect(href.searchParams.get("push")).toBe(ssh)
    expect(link()?.parentElement?.className).toBe("repo-clone-with-apps")
    const icon = link()?.firstElementChild as HTMLImageElement
    expect(icon.tagName).toBe("IMG")
    expect(icon.src).toMatch(/gitgud\.png$/)
    expect(icon.alt).toBe("")
    expect(icon.width).toBe(16)
    expect(link()?.textContent).toBe("Open with GitGud")
  })

  it("works for a late-rendered, SSH-only menu and does not duplicate the entry", async () => {
    stop = installGitGudLinks(document)
    document.body.innerHTML = `
      <div class="clone-panel-popup">
        <button class="repo-clone-ssh" data-link="git@forge.example:team/my-repo.git">SSH</button>
      </div>`
    await Promise.resolve()
    const href = new URL(link()!.href)
    expect(href.searchParams.get("fetch")).toBe("git@forge.example:team/my-repo.git")
    expect(href.searchParams.has("push")).toBe(false)
    document.body.append(document.querySelector(".clone-panel-popup")!)
    await Promise.resolve()
    expect(document.querySelectorAll("[data-ggt-gitgud]")).toHaveLength(1)
  })

  it("supports HTTPS-only menus and ignores embedded credentials", () => {
    document.body.innerHTML = `
      <div class="clone-panel-popup"><button class="repo-clone-https" data-link="${https}"></button></div>
      <div class="clone-panel-popup"><button class="repo-clone-https" data-link="https://user:token@forge.example/repo.git"></button></div>`
    stop = installGitGudLinks(document)
    expect(document.querySelectorAll("[data-ggt-gitgud]")).toHaveLength(1)
    expect(new URL(link()!.href).searchParams.has("push")).toBe(false)
  })
})
