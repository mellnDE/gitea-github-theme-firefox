// SPDX-License-Identifier: Apache-2.0
// Background module managing default state initialization and dynamic custom-domain content script registration.

import { STORAGE_KEY, createDefaultState, loadState, saveState } from "./shared/storage"
import type { RuntimeMessage } from "./shared/types"
import { getBrowser } from "./shared/webext"

const CUSTOM_SCRIPT_ID = "ggt-custom-domains"

let syncInFlight = false
let syncQueued = false

async function syncCustomDomainContentScripts(): Promise<void> {
  if (syncInFlight) {
    syncQueued = true
    return
  }
  syncInFlight = true
  try {
    const browserApi = getBrowser()
    const state = await loadState()
    const matches: string[] = []

    for (const site of Object.values(state.sites)) {
      if (site.builtIn || !site.enabled) continue
      const pattern = `${site.origin}/*`
      try {
        const granted = await browserApi.permissions.contains({ origins: [pattern] })
        if (granted && !matches.includes(pattern)) {
          matches.push(pattern)
        }
      } catch {
        // Ignore invalid origin patterns gracefully.
      }
    }

    const existing = await browserApi.scripting.getRegisteredContentScripts({ ids: [CUSTOM_SCRIPT_ID] })
    if (existing.length > 0) {
      await browserApi.scripting.unregisterContentScripts({ ids: [CUSTOM_SCRIPT_ID] })
    }

    if (matches.length > 0) {
      await browserApi.scripting.registerContentScripts([
        {
          id: CUSTOM_SCRIPT_ID,
          js: ["content.js"],
          matches,
          runAt: "document_start",
          persistAcrossSessions: true,
        },
      ])
    }
  } catch (err) {
    console.error("[Gitea GitHub Theme] Failed to sync custom domain scripts:", err)
  } finally {
    syncInFlight = false
    if (syncQueued) {
      syncQueued = false
      void syncCustomDomainContentScripts()
    }
  }
}

const browserApi = getBrowser()

browserApi.runtime.onInstalled.addListener(() => {
  void (async () => {
    const current = await browserApi.storage.local.get(STORAGE_KEY)
    if (!current[STORAGE_KEY]) {
      await saveState(createDefaultState())
    }
    await syncCustomDomainContentScripts()
  })()
})

browserApi.runtime.onStartup.addListener(() => {
  void syncCustomDomainContentScripts()
})

browserApi.permissions.onAdded.addListener(() => {
  void syncCustomDomainContentScripts()
})

browserApi.permissions.onRemoved.addListener(() => {
  void syncCustomDomainContentScripts()
})

browserApi.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && STORAGE_KEY in changes) {
    void syncCustomDomainContentScripts()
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
