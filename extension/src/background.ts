// SPDX-License-Identifier: Apache-2.0
// Background module managing default state initialization and dynamic custom-domain content script registration.

import { STORAGE_KEY, createDefaultState, loadState, normalizeInstanceOrigin, saveState } from "./shared/storage"
import type { RuntimeMessage } from "./shared/types"
import { getBrowser } from "./shared/webext"

const CUSTOM_SCRIPT_ID = "ggt-custom-domains"

const browserApi = getBrowser()
let pendingSync = Promise.resolve()

async function injectOpenTabs(matches: string[]): Promise<void> {
  if (matches.length === 0) return
  const tabs = await browserApi.tabs.query({ url: matches })
  await Promise.allSettled(tabs.flatMap(tab =>
    typeof tab.id === "number"
      ? [browserApi.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] })]
      : []
  ))
}

function syncCustomDomainContentScripts(): Promise<void> {
  const sync = pendingSync.then(async () => {
    const state = await loadState()
    const matches = new Set<string>()

    for (const site of Object.values(state.sites)) {
      if (site.builtIn || !site.enabled) continue
      const pattern = normalizeInstanceOrigin(site.origin)?.matchPattern
      if (pattern && await browserApi.permissions.contains({ origins: [pattern] })) matches.add(pattern)
    }

    const [existing] = await browserApi.scripting.getRegisteredContentScripts({ ids: [CUSTOM_SCRIPT_ID] })
    const registered = new Set(existing?.matches ?? [])
    const added = [...matches].filter(pattern => !registered.has(pattern))
    if (added.length === 0 && matches.size === registered.size) return

    if (matches.size === 0) {
      await browserApi.scripting.unregisterContentScripts({ ids: [CUSTOM_SCRIPT_ID] })
    } else if (existing) {
      await browserApi.scripting.updateContentScripts([{ id: CUSTOM_SCRIPT_ID, matches: [...matches] }])
    } else {
      await browserApi.scripting.registerContentScripts([{
        id: CUSTOM_SCRIPT_ID,
        js: ["content.js"],
        matches: [...matches],
        runAt: "document_start",
        persistAcrossSessions: true,
      }])
    }
    await injectOpenTabs(added)
  })
  pendingSync = sync.catch(err => console.error("[Gitea GitHub Theme] Failed to sync custom domain scripts:", err))
  return sync
}

function syncInBackground() {
  void syncCustomDomainContentScripts().catch(() => undefined)
}

browserApi.runtime.onInstalled.addListener(() => {
  void (async () => {
    const current = await browserApi.storage.local.get(STORAGE_KEY)
    if (!current[STORAGE_KEY]) await saveState(createDefaultState())
    await syncCustomDomainContentScripts()
    await injectOpenTabs(["https://gitea.com/*"])
  })().catch(err => console.error("[Gitea GitHub Theme] Failed to initialize:", err))
})

browserApi.runtime.onStartup.addListener(() => {
  syncInBackground()
})

browserApi.permissions.onAdded.addListener(() => {
  syncInBackground()
})

browserApi.permissions.onRemoved.addListener(() => {
  syncInBackground()
})

browserApi.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && STORAGE_KEY in changes) {
    syncInBackground()
  }
})

browserApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const msg = message as Partial<RuntimeMessage> | null
  if (!msg || typeof msg !== "object") return false

  if (msg.type === "sync-domains") {
    void syncCustomDomainContentScripts()
      .then(() => sendResponse({ ok: true }))
      .catch(err => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }))
    return true
  }

  if (msg.type === "inject-tab" && typeof msg.tabId === "number") {
    void browserApi.scripting
      .executeScript({ target: { tabId: msg.tabId }, files: ["content.js"] })
      .then(() => sendResponse({ ok: true }))
      .catch(err => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }))
    return true
  }

  return false
})
