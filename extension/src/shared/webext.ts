// SPDX-License-Identifier: Apache-2.0
// Minimal typed interface for Firefox WebExtension `browser` APIs.

export interface StorageChange {
  oldValue?: unknown
  newValue?: unknown
}

export interface BrowserApi {
  storage: {
    local: {
      get(keys?: string | string[] | null): Promise<Record<string, unknown>>
      set(items: Record<string, unknown>): Promise<void>
      remove(keys: string | string[]): Promise<void>
    }
    onChanged: {
      addListener(callback: (changes: Record<string, StorageChange>, areaName: string) => void): void
      removeListener(callback: (changes: Record<string, StorageChange>, areaName: string) => void): void
    }
  }
  runtime: {
    getURL(path: string): string
    getManifest(): { version: string; name: string }
    openOptionsPage(): Promise<void>
    sendMessage(message: unknown): Promise<unknown>
    onInstalled: {
      addListener(callback: (details: { reason: string }) => void): void
    }
    onStartup: {
      addListener(callback: () => void): void
    }
    onMessage: {
      addListener(
        callback: (
          message: unknown,
          sender: { tab?: { id?: number; url?: string } },
          sendResponse: (response?: unknown) => void
        ) => boolean | void | Promise<unknown>
      ): void
    }
  }
  permissions: {
    contains(permissions: { origins?: string[]; permissions?: string[] }): Promise<boolean>
    request(permissions: { origins?: string[]; permissions?: string[] }): Promise<boolean>
    remove(permissions: { origins?: string[]; permissions?: string[] }): Promise<boolean>
    getAll(): Promise<{ origins?: string[]; permissions?: string[] }>
    onAdded: {
      addListener(callback: (permissions: { origins?: string[] }) => void): void
    }
    onRemoved: {
      addListener(callback: (permissions: { origins?: string[] }) => void): void
    }
  }
  scripting: {
    registerContentScripts(
      scripts: Array<{
        id: string
        matches: string[]
        js: string[]
        runAt?: "document_start" | "document_end" | "document_idle"
        persistAcrossSessions?: boolean
      }>
    ): Promise<void>
    updateContentScripts(scripts: Array<{ id: string; matches: string[] }>): Promise<void>
    unregisterContentScripts(filter?: { ids?: string[] }): Promise<void>
    getRegisteredContentScripts(filter?: { ids?: string[] }): Promise<Array<{ id: string; matches?: string[] }>>
    executeScript(injection: { target: { tabId: number }; files: string[] }): Promise<unknown[]>
  }
  tabs: {
    query(queryInfo: { active?: boolean; currentWindow?: boolean; url?: string[] }): Promise<Array<{ id?: number; url?: string }>>
  }
}

export function getBrowser(): BrowserApi {
  const api = (globalThis as { browser?: BrowserApi }).browser
  if (!api) {
    throw new Error("WebExtension `browser` API is not available in this context.")
  }
  return api
}

export function hasBrowserApi(): boolean {
  return Boolean((globalThis as { browser?: BrowserApi }).browser)
}
