// SPDX-License-Identifier: Apache-2.0
// Compact toolbar popup controller with instant live theme hot-swapping and 1-click site enabling.

import { loadBundledManifest } from "../shared/catalog"
import { clearAndAppend, createSwatchDots, el } from "../shared/dom"
import { loadState, normalizeInstanceOrigin, updateState } from "../shared/storage"
import type { BundledThemeManifest, ExtensionState } from "../shared/types"
import { fetchUpdate, readUpdateCache, updateCacheKey } from "../shared/updates"
import { getBrowser } from "../shared/webext"

let state: ExtensionState
let manifest: BundledThemeManifest
let activeTabId: number | undefined
let activeSite: { hostname: string; origin: string; matchPattern: string } | null = null

const siteStatusEl = document.getElementById("site-status") as HTMLElement
const globalToggle = document.getElementById("global-toggle") as HTMLInputElement
const siteBanner = document.getElementById("site-banner") as HTMLElement
const siteBannerText = document.getElementById("site-banner-text") as HTMLElement
const enableSiteBtn = document.getElementById("enable-site-btn") as HTMLButtonElement
const siteOverrideRow = document.getElementById("site-override-row") as HTMLElement
const siteOverrideLabel = document.getElementById("site-override-label") as HTMLElement
const siteToggle = document.getElementById("site-toggle") as HTMLInputElement
const modeAutoBtn = document.getElementById("mode-auto-btn") as HTMLButtonElement
const modeSingleBtn = document.getElementById("mode-single-btn") as HTMLButtonElement
const autoSummary = document.getElementById("auto-summary") as HTMLElement
const autoLightSelect = document.getElementById("auto-light-select") as HTMLSelectElement
const autoDarkSelect = document.getElementById("auto-dark-select") as HTMLSelectElement
const searchInput = document.getElementById("theme-search") as HTMLInputElement
const themeListEl = document.getElementById("theme-list") as HTMLElement
const openDashboardBtn = document.getElementById("open-dashboard-btn") as HTMLButtonElement

function allConcreteThemes() {
  const custom = Object.values(state.customThemes).map(t => ({
    id: t.id,
    name: t.name,
    colorScheme: t.colorScheme,
    swatches: t.swatches,
    isCustom: true,
  }))
  const bundled = manifest.themes.map(t => ({
    id: t.id,
    name: t.name,
    colorScheme: t.colorScheme,
    swatches: t.swatches,
    isCustom: false,
  }))
  return [...custom, ...bundled]
}

function populateAutoSelects() {
  const themes = allConcreteThemes()
  const fillSelect = (select: HTMLSelectElement, selectedId: string) => {
    const opts = themes.map(t =>
      el("option", { value: t.id }, [`${t.name} (${t.isCustom ? "Custom · " : ""}${t.colorScheme})`])
    )
    clearAndAppend(select, opts)
    select.value = selectedId
  }
  fillSelect(autoLightSelect, state.autoLightThemeId)
  fillSelect(autoDarkSelect, state.autoDarkThemeId)
}

function renderSiteSection() {
  if (!activeSite) {
    siteStatusEl.textContent = "Global settings"
    siteBanner.classList.add("hidden")
    siteOverrideRow.classList.add("hidden")
    return
  }

  const rule = state.sites[activeSite.hostname]
  if (rule) {
    siteStatusEl.textContent = rule.enabled ? `Active on ${rule.hostname}` : `Paused on ${rule.hostname}`
    siteBanner.classList.add("hidden")
    siteOverrideRow.classList.remove("hidden")
    siteOverrideLabel.textContent = `Enabled on ${rule.hostname}`
    siteToggle.checked = rule.enabled
  } else {
    siteStatusEl.textContent = activeSite.hostname
    siteOverrideRow.classList.add("hidden")
    siteBanner.classList.remove("hidden")
    siteBannerText.textContent = `Not active on ${activeSite.hostname}`
  }
}

function renderThemeList() {
  const q = searchInput.value.trim().toLowerCase()
  const nodes: Node[] = []

  // Auto presets section
  const matchingPresets = manifest.autoPresets.filter(
    p => !q || p.name.toLowerCase().includes(q) || p.series.toLowerCase().includes(q)
  )
  if (matchingPresets.length > 0) {
    nodes.push(el("div", { className: "list-section-label" }, ["Auto Light / Dark Pairs"]))
    for (const preset of matchingPresets) {
      const isSelected =
        state.mode === "auto" &&
        state.autoLightThemeId === preset.lightThemeId &&
        state.autoDarkThemeId === preset.darkThemeId
      const light = manifest.themes.find(t => t.id === preset.lightThemeId)
      const dark = manifest.themes.find(t => t.id === preset.darkThemeId)
      const btn = el(
        "button",
        { type: "button", className: `theme-row${isSelected ? " active" : ""}` },
        [
          el("span", { className: "theme-row-left" }, [
            createSwatchDots({
              body: light?.swatches.body || "#ffffff",
              surface: dark?.swatches.body || "#0d1117",
              primary: dark?.swatches.primary || "#4493f8",
            }),
            el("span", { className: "theme-row-name" }, [preset.name]),
          ]),
          el("span", { className: `badge${isSelected ? " active-badge" : ""}` }, [isSelected ? "Active" : "Auto"]),
        ]
      )
      btn.addEventListener("click", () => {
        void updateState(draft => {
          draft.mode = "auto"
          draft.autoLightThemeId = preset.lightThemeId
          draft.autoDarkThemeId = preset.darkThemeId
        }).then(next => {
          state = next
          renderAll()
        })
      })
      nodes.push(btn)
    }
  }

  // Custom imported themes
  const customThemes = Object.values(state.customThemes).filter(
    t => !q || t.name.toLowerCase().includes(q) || t.colorScheme.includes(q)
  )
  if (customThemes.length > 0) {
    nodes.push(el("div", { className: "list-section-label" }, ["Imported Custom Themes"]))
    for (const t of customThemes) {
      const isSelected = state.mode === "single" && state.activeThemeId === t.id
      const btn = el(
        "button",
        { type: "button", className: `theme-row${isSelected ? " active" : ""}` },
        [
          el("span", { className: "theme-row-left" }, [
            createSwatchDots(t.swatches),
            el("span", { className: "theme-row-name" }, [t.name]),
          ]),
          el("span", { className: `badge${isSelected ? " active-badge" : ""}` }, [
            isSelected ? "Active" : t.colorScheme,
          ]),
        ]
      )
      btn.addEventListener("click", () => {
        void updateState(draft => {
          draft.mode = "single"
          draft.activeThemeId = t.id
        }).then(next => {
          state = next
          renderAll()
        })
      })
      nodes.push(btn)
    }
  }

  // Bundled concrete themes
  const bundled = manifest.themes.filter(
    t => !q || t.name.toLowerCase().includes(q) || t.series.toLowerCase().includes(q) || t.colorScheme.includes(q)
  )
  if (bundled.length > 0) {
    nodes.push(el("div", { className: "list-section-label" }, ["Built-in Themes"]))
    for (const t of bundled) {
      const isSelected = state.mode === "single" && state.activeThemeId === t.id
      const btn = el(
        "button",
        { type: "button", className: `theme-row${isSelected ? " active" : ""}` },
        [
          el("span", { className: "theme-row-left" }, [
            createSwatchDots(t.swatches),
            el("span", { className: "theme-row-name" }, [t.name]),
          ]),
          el("span", { className: `badge${isSelected ? " active-badge" : ""}` }, [
            isSelected ? "Active" : t.colorScheme,
          ]),
        ]
      )
      btn.addEventListener("click", () => {
        void updateState(draft => {
          draft.mode = "single"
          draft.activeThemeId = t.id
        }).then(next => {
          state = next
          renderAll()
        })
      })
      nodes.push(btn)
    }
  }

  if (nodes.length === 0) {
    nodes.push(el("div", { className: "empty-state" }, [`No themes match "${searchInput.value.trim()}".`]))
  }

  clearAndAppend(themeListEl, nodes)
}

function renderAll() {
  globalToggle.checked = state.enabled
  modeAutoBtn.classList.toggle("active", state.mode === "auto")
  modeSingleBtn.classList.toggle("active", state.mode === "single")
  autoSummary.classList.toggle("hidden", state.mode !== "auto")
  populateAutoSelects()
  renderSiteSection()
  renderThemeList()
}

function setupUpdates() {
  const browserApi = getBrowser()
  const checkButton = document.querySelector<HTMLButtonElement>("#check-updates")!
  const installLink = document.querySelector<HTMLAnchorElement>("#install-update")!
  const status = document.getElementById("update-status")!
  const installed = browserApi.runtime.getManifest().version

  async function check(manual: boolean) {
    checkButton.disabled = true
    if (manual) status.textContent = "Checking GitHub…"
    try {
      const storage = await browserApi.storage.local.get(updateCacheKey).catch(() => ({} as Record<string, unknown>))
      let update = manual ? undefined : readUpdateCache(storage[updateCacheKey], installed, Date.now())
      if (update === undefined) {
        update = await fetchUpdate(installed)
        await browserApi.storage.local.set({
          [updateCacheKey]: { installed, checkedAt: Date.now(), update },
        }).catch(() => undefined)
      }
      installLink.classList.toggle("hidden", !update)
      if (update) {
        installLink.href = update.url
        installLink.textContent = `Open ${update.version} on GitHub`
      } else {
        installLink.removeAttribute("href")
      }
      status.textContent = update ? `Update ${update.version} available` : manual ? "You’re up to date" : ""
    } catch {
      if (manual) status.textContent = "GitHub is unavailable. Try again."
    } finally {
      checkButton.disabled = false
    }
  }

  checkButton.addEventListener("click", () => void check(true))
  void check(false)
}

async function init() {
  const browserApi = getBrowser()
  const [loadedState, loadedManifest, tabs] = await Promise.all([
    loadState(),
    loadBundledManifest(),
    browserApi.tabs.query({ active: true, currentWindow: true }).catch(() => []),
  ])
  state = loadedState
  manifest = loadedManifest

  const tab = tabs[0]
  activeTabId = tab?.id
  if (tab?.url) {
    const normalized = normalizeInstanceOrigin(tab.url)
    if (normalized) activeSite = normalized
  }

  renderAll()

  globalToggle.addEventListener("change", () => {
    void updateState(draft => {
      draft.enabled = globalToggle.checked
    }).then(next => {
      state = next
      renderAll()
    })
  })

  siteToggle.addEventListener("change", () => {
    if (!activeSite) return
    const host = activeSite.hostname
    void updateState(draft => {
      if (draft.sites[host]) draft.sites[host].enabled = siteToggle.checked
    }).then(next => {
      state = next
      renderSiteSection()
    })
  })

  enableSiteBtn.addEventListener("click", () => {
    if (!activeSite) return
    const site = activeSite
    void (async () => {
      const granted = await browserApi.permissions.request({ origins: [site.matchPattern] })
      if (!granted) return
      state = await updateState(draft => {
        draft.sites[site.hostname] = {
          hostname: site.hostname,
          origin: site.origin,
          builtIn: site.hostname === "gitea.com",
          enabled: true,
          overrideTheme: false,
        }
      })
      await browserApi.runtime.sendMessage({ type: "sync-domains" }).catch(() => undefined)
      if (typeof activeTabId === "number") {
        await browserApi.runtime.sendMessage({ type: "inject-tab", tabId: activeTabId }).catch(() => undefined)
      }
      renderSiteSection()
    })()
  })

  modeAutoBtn.addEventListener("click", () => {
    void updateState(draft => {
      draft.mode = "auto"
    }).then(next => {
      state = next
      renderAll()
    })
  })

  modeSingleBtn.addEventListener("click", () => {
    void updateState(draft => {
      draft.mode = "single"
    }).then(next => {
      state = next
      renderAll()
    })
  })

  autoLightSelect.addEventListener("change", () => {
    void updateState(draft => {
      draft.mode = "auto"
      draft.autoLightThemeId = autoLightSelect.value
    }).then(next => {
      state = next
      renderThemeList()
    })
  })

  autoDarkSelect.addEventListener("change", () => {
    void updateState(draft => {
      draft.mode = "auto"
      draft.autoDarkThemeId = autoDarkSelect.value
    }).then(next => {
      state = next
      renderThemeList()
    })
  })

  searchInput.addEventListener("input", renderThemeList)

  openDashboardBtn.addEventListener("click", () => {
    void browserApi.runtime.openOptionsPage().then(() => window.close())
  })
}

setupUpdates()
void init()
