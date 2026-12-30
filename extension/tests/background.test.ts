// SPDX-License-Identifier: Apache-2.0

import { afterEach, expect, it, vi } from "vitest"
import { createDefaultState, STORAGE_KEY } from "../src/shared/storage"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it("registers permitted custom-port sites at document start and keeps registration on theme changes", async () => {
  const pattern = "http://localhost/*"
  const state = createDefaultState()
  state.sites.localhost = {
    hostname: "localhost",
    origin: "http://localhost:3090",
    builtIn: false,
    enabled: true,
    overrideTheme: false,
  }

  type Registration = { id: string; matches: string[] }
  let registrations: Registration[] = []
  const register = vi.fn(async (scripts: Registration[]) => { registrations = scripts })
  const unregister = vi.fn()
  const update = vi.fn()
  const inject = vi.fn().mockResolvedValue([])
  const onMessage = { addListener: vi.fn() }
  const onStartup = { addListener: vi.fn() }
  const onChanged = { addListener: vi.fn() }
  const event = () => ({ addListener: vi.fn() })
  const query = vi.fn().mockResolvedValue([{ id: 8 }])
  const contains = vi.fn().mockResolvedValue(true)

  vi.stubGlobal("browser", {
    runtime: { onInstalled: event(), onStartup, onMessage },
    permissions: { contains, onAdded: event(), onRemoved: event() },
    storage: { local: { get: async () => ({ [STORAGE_KEY]: state }) }, onChanged },
    scripting: {
      getRegisteredContentScripts: async () => registrations,
      registerContentScripts: register,
      unregisterContentScripts: unregister,
      updateContentScripts: update,
      executeScript: inject,
    },
    tabs: { query },
  })
  await import("../src/background")

  onStartup.addListener.mock.calls[0][0]()
  const waitForSync = () => new Promise(resolve => {
    onMessage.addListener.mock.calls[0][0]({ type: "sync-domains" }, {}, resolve)
  })
  expect(await waitForSync()).toEqual({ ok: true })
  expect(contains).toHaveBeenCalledWith({ origins: [pattern] })
  expect(register).toHaveBeenCalledWith([{
    id: "ggt-custom-domains",
    js: ["content.js"],
    matches: [pattern],
    runAt: "document_start",
    persistAcrossSessions: true,
  }])
  expect(query).toHaveBeenCalledWith({ url: [pattern] })
  expect(inject).toHaveBeenCalledWith({ target: { tabId: 8 }, files: ["content.js"] })

  state.experimentalGithubTheme = true
  onChanged.addListener.mock.calls[0][0]({ [STORAGE_KEY]: {} }, "local")
  expect(await waitForSync()).toEqual({ ok: true })
  expect(register).toHaveBeenCalledTimes(1)
  expect(update).not.toHaveBeenCalled()
  expect(unregister).not.toHaveBeenCalled()
})
