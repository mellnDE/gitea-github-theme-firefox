// SPDX-License-Identifier: Apache-2.0

import gitGudLogo from "../assets/gitgud.png"

const panelSelector = ".clone-panel-popup"
const linkSelector = "[data-ggt-gitgud]"

function cloneLink(panel: Element, transport: "https" | "ssh"): string | null {
  const value = panel.querySelector(`.repo-clone-${transport}[data-link]`)?.getAttribute("data-link")?.trim()
  if (!value || /[\s\u0000-\u001f\u007f]/u.test(value)) return null

  if (transport === "ssh" && /^[\w.-]+@[\w.-]+:[^:]+$/u.test(value)) return value
  try {
    const url = new URL(value)
    if (!url.hostname || url.pathname === "/" || url.password || url.search || url.hash) return null
    if (transport === "https" && url.protocol === "https:" && !url.username) return value
    if (transport === "ssh" && url.protocol === "ssh:") return value
  } catch {
    // Ignore unsupported clone URLs.
  }
  return null
}

function addGitGudLink(panel: Element) {
  const existing = panel.querySelector<HTMLAnchorElement>(linkSelector)
  const https = cloneLink(panel, "https")
  const ssh = cloneLink(panel, "ssh")
  const fetchUrl = https ?? ssh
  if (!fetchUrl) {
    existing?.remove()
    return
  }

  const params = new URLSearchParams({ fetch: fetchUrl })
  if (https && ssh) params.set("push", ssh)
  const href = `gitgud://import/v1?${params}`
  if (existing) {
    existing.href = href
    return
  }

  const link = panel.ownerDocument.createElement("a")
  link.className = "item muted"
  link.setAttribute("data-ggt-gitgud", "")
  link.href = href
  const icon = panel.ownerDocument.createElement("img")
  icon.src = gitGudLogo
  icon.alt = ""
  icon.width = 16
  icon.height = 16
  icon.style.cssText = "flex-shrink: 0; margin-right: 4px; object-fit: contain"
  const label = panel.ownerDocument.documentElement.lang.toLowerCase().split("-")[0] === "de"
    ? "Mit GitGud öffnen"
    : "Open with GitGud"
  link.append(icon, label)

  const apps = panel.querySelector(".repo-clone-with-apps")
  if (apps) {
    apps.append(link)
  } else {
    const list = panel.ownerDocument.createElement("div")
    list.className = "flex-items-block clone-panel-list"
    list.append(link)
    const field = panel.querySelector(".repo-clone-url")?.closest(".clone-panel-field")
    if (field) field.after(list)
    else panel.append(list)
  }
}

export function installGitGudLinks(doc: Document) {
  const observer = new MutationObserver(records => {
    const panels = new Set<Element>()
    for (const record of records) {
      // The HTML parser and Gitea can insert or move the panel in pieces.
      if (record.target instanceof Element) {
        const panel = record.target.closest(panelSelector)
        if (panel) panels.add(panel)
      }
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue
        if (node.matches(panelSelector)) panels.add(node)
        node.querySelectorAll(panelSelector).forEach(panel => panels.add(panel))
      }
    }
    panels.forEach(addGitGudLink)
  })
  observer.observe(doc, { childList: true, subtree: true })
  doc.querySelectorAll(panelSelector).forEach(addGitGudLink)
  return () => observer.disconnect()
}
