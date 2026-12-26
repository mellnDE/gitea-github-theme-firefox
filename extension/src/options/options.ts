// SPDX-License-Identifier: Apache-2.0
// Full 5-section Personalization Dashboard controller (Themes, Import, Personalization, Instances, Backup & About).

import { loadBundledManifest } from "../shared/catalog"
import { clearAndAppend, createSwatchStrip, el } from "../shared/dom"
import { LAYOUT_FIELDS, LAYOUT_PRESETS } from "../shared/overrideCss"
import {
  STORAGE_KEY,
  createDefaultState,
  exportBackupJson,
  loadState,
  normalizeInstanceOrigin,
  parseBackupJson,
  saveState,
  updateState,
} from "../shared/storage"
import {
  createCustomThemeFromCss,
  fetchThemeFromUrl,
  parseGiteaThemeCss,
  resolveMultiFileImport,
} from "../shared/themeParser"
import type { BundledThemeManifest, CustomTheme, ExtensionState, LayoutSettings } from "../shared/types"
import { getBrowser } from "../shared/webext"

const SECTION_TITLES: Record<string, string> = {
  themes: "Themes Gallery",
  import: "Import Themes",
  personalize: "Personalization & Layout",
  instances: "Gitea Instances",
  backup: "Backup & About",
}

const ACCENT_CHIPS = [
  { label: "GitHub Blue", hex: "#4493f8" },
  { label: "Emerald", hex: "#2ea043" },
  { label: "Mauve", hex: "#cba6f7" },
  { label: "Pink", hex: "#ec6cb9" },
  { label: "Orange", hex: "#f0883e" },
  { label: "Amber", hex: "#d29922" },
  { label: "Crimson", hex: "#f85149" },
  { label: "Teal", hex: "#39c5cf" },
]

const UI_FONT_CHIPS = ["Inter", "Segoe UI", "Roboto", "Ubuntu", "Noto Sans"]
const CODE_FONT_CHIPS = ["JetBrains Mono", "Fira Code", "Cascadia Code", "Source Code Pro", "IBM Plex Mono"]

let state: ExtensionState
let manifest: BundledThemeManifest
let activeCategory = "all"
let editingThemeId: string | null = null

const pageTitleEl = document.getElementById("page-title") as HTMLElement
const activeThemePill = document.getElementById("active-theme-pill") as HTMLElement
const masterToggle = document.getElementById("master-toggle") as HTMLInputElement
const toastContainer = document.getElementById("toast-container") as HTMLElement

function showToast(message: string, kind: "info" | "success" | "error" = "info") {
  const toast = el("div", { className: `toast ${kind}` }, [message])
  toastContainer.append(toast)
  setTimeout(() => toast.remove(), 4000)
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = el("a", { href: url, download: filename })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function findThemeName(id: string): string {
  const custom = state.customThemes[id]
  if (custom) return custom.name
  const bundled = manifest.themes.find(t => t.id === id)
  return bundled ? bundled.name : id
}

function allConcreteThemes() {
  return [
    ...Object.values(state.customThemes).map(t => ({
      id: t.id,
      name: t.name,
      series: "custom",
      seriesLabel: "Custom Imported",
      colorScheme: t.colorScheme,
      swatches: t.swatches,
      isCustom: true,
    })),
    ...manifest.themes.map(t => ({
      id: t.id,
      name: t.name,
      series: t.series,
      seriesLabel: manifest.series.find(s => s.id === t.series)?.label || t.series,
      colorScheme: t.colorScheme,
      swatches: t.swatches,
      isCustom: false,
    })),
  ]
}

async function applyStateChange(updater: (draft: ExtensionState) => void) {
  state = await updateState(updater)
  renderAll()
}

function renderHeaderStatus() {
  masterToggle.checked = state.enabled
  if (!state.enabled) {
    activeThemePill.textContent = "Disabled (native Gitea theme)"
    activeThemePill.className = "pill"
    return
  }
  if (state.mode === "auto") {
    activeThemePill.textContent = `Auto: ${findThemeName(state.autoLightThemeId)} / ${findThemeName(state.autoDarkThemeId)}`
  } else {
    activeThemePill.textContent = `Active: ${findThemeName(state.activeThemeId)}`
  }
  activeThemePill.className = "pill pill-accent"
}

function renderThemesSection() {
  const autoBtn = document.getElementById("dash-mode-auto") as HTMLButtonElement
  const singleBtn = document.getElementById("dash-mode-single") as HTMLButtonElement
  const autoPair = document.getElementById("dash-auto-pair") as HTMLElement
  const autoPresetsWrap = document.getElementById("dash-auto-presets") as HTMLElement
  const lightSelect = document.getElementById("dash-auto-light") as HTMLSelectElement
  const darkSelect = document.getElementById("dash-auto-dark") as HTMLSelectElement
  const searchInput = document.getElementById("gallery-search") as HTMLInputElement
  const filtersWrap = document.getElementById("category-filters") as HTMLElement
  const grid = document.getElementById("theme-grid") as HTMLElement

  autoBtn.classList.toggle("active", state.mode === "auto")
  singleBtn.classList.toggle("active", state.mode === "single")
  autoPair.classList.toggle("hidden", state.mode !== "auto")
  autoPresetsWrap.classList.toggle("hidden", state.mode !== "auto")

  const themes = allConcreteThemes()
  const fillSelect = (sel: HTMLSelectElement, val: string) => {
    clearAndAppend(
      sel,
      themes.map(t => el("option", { value: t.id }, [`${t.name} (${t.isCustom ? "Custom · " : ""}${t.colorScheme})`]))
    )
    sel.value = val
  }
  fillSelect(lightSelect, state.autoLightThemeId)
  fillSelect(darkSelect, state.autoDarkThemeId)

  clearAndAppend(
    autoPresetsWrap,
    manifest.autoPresets.map(preset => {
      const selected =
        state.mode === "auto" &&
        state.autoLightThemeId === preset.lightThemeId &&
        state.autoDarkThemeId === preset.darkThemeId
      const btn = el("button", { type: "button", className: `chip${selected ? " active" : ""}` }, [preset.name])
      btn.addEventListener("click", () => {
        void applyStateChange(d => {
          d.mode = "auto"
          d.autoLightThemeId = preset.lightThemeId
          d.autoDarkThemeId = preset.darkThemeId
        }).then(() => showToast(`Auto pair set to ${preset.name}.`, "success"))
      })
      return btn
    })
  )

  const categories = [
    { id: "all", label: `All (${themes.length})` },
    ...(Object.keys(state.customThemes).length > 0
      ? [{ id: "custom", label: `Custom Imported (${Object.keys(state.customThemes).length})` }]
      : []),
    ...manifest.series.map(s => ({
      id: s.id,
      label: s.label,
    })),
  ]
  if (activeCategory !== "all" && !categories.some(c => c.id === activeCategory)) {
    activeCategory = "all"
  }

  clearAndAppend(
    filtersWrap,
    categories.map(cat => {
      const btn = el(
        "button",
        { type: "button", className: `chip${activeCategory === cat.id ? " active" : ""}` },
        [cat.label]
      )
      btn.addEventListener("click", () => {
        activeCategory = cat.id
        renderThemesSection()
      })
      return btn
    })
  )

  const query = searchInput.value.trim().toLowerCase()
  const filtered = themes.filter(t => {
    if (activeCategory !== "all" && t.series !== activeCategory) return false
    if (!query) return true
    return (
      t.name.toLowerCase().includes(query) ||
      t.seriesLabel.toLowerCase().includes(query) ||
      t.colorScheme.includes(query)
    )
  })

  if (filtered.length === 0) {
    clearAndAppend(grid, [el("div", { className: "empty-state" }, ["No themes match your current filter."])])
    return
  }

  clearAndAppend(
    grid,
    filtered.map(t => {
      const isSingleActive = state.mode === "single" && state.activeThemeId === t.id
      const isAutoLight = state.mode === "auto" && state.autoLightThemeId === t.id
      const isAutoDark = state.mode === "auto" && state.autoDarkThemeId === t.id
      const isActive = isSingleActive || isAutoLight || isAutoDark

      const applyBtn = el(
        "button",
        { type: "button", className: `btn btn-sm${isSingleActive ? " btn-primary" : " btn-secondary"}` },
        [isSingleActive ? "Active" : "Apply"]
      )
      applyBtn.addEventListener("click", () => {
        void applyStateChange(d => {
          d.mode = "single"
          d.activeThemeId = t.id
        }).then(() => showToast(`Applied "${t.name}".`, "success"))
      })

      const setLightBtn = el(
        "button",
        { type: "button", className: `btn btn-sm${isAutoLight ? " btn-primary" : ""}` },
        [isAutoLight ? "Auto Light ✓" : "Use Light"]
      )
      setLightBtn.addEventListener("click", () => {
        void applyStateChange(d => {
          d.mode = "auto"
          d.autoLightThemeId = t.id
        }).then(() => showToast(`Set "${t.name}" as Auto Light theme.`, "success"))
      })

      const setDarkBtn = el(
        "button",
        { type: "button", className: `btn btn-sm${isAutoDark ? " btn-primary" : ""}` },
        [isAutoDark ? "Auto Dark ✓" : "Use Dark"]
      )
      setDarkBtn.addEventListener("click", () => {
        void applyStateChange(d => {
          d.mode = "auto"
          d.autoDarkThemeId = t.id
        }).then(() => showToast(`Set "${t.name}" as Auto Dark theme.`, "success"))
      })

      return el("article", { className: `theme-card${isActive ? " is-active" : ""}` }, [
        createSwatchStrip(t.swatches),
        el("div", { className: "theme-card-body" }, [
          el("h3", { className: "theme-card-title" }, [t.name]),
          el("div", { className: "theme-card-meta" }, [
            el("span", { className: "pill" }, [t.colorScheme]),
            el("span", { className: `pill${t.isCustom ? " pill-accent" : ""}` }, [t.seriesLabel]),
          ]),
          el("div", { className: "theme-card-actions" }, [
            applyBtn,
            state.mode === "auto" ? setLightBtn : null,
            state.mode === "auto" ? setDarkBtn : null,
          ]),
        ]),
      ])
    })
  )
}

function openEditModal(theme: CustomTheme) {
  editingThemeId = theme.id
  const modal = document.getElementById("edit-modal") as HTMLElement
  const nameInput = document.getElementById("edit-theme-name") as HTMLInputElement
  const cssInput = document.getElementById("edit-theme-css") as HTMLTextAreaElement
  nameInput.value = theme.name
  cssInput.value = theme.css
  modal.classList.remove("hidden")
}

function closeEditModal() {
  editingThemeId = null
  document.getElementById("edit-modal")?.classList.add("hidden")
}

function renderCustomThemesList() {
  const list = document.getElementById("custom-themes-list") as HTMLElement
  const themes = Object.values(state.customThemes).sort((a, b) => b.importedAt.localeCompare(a.importedAt))

  if (themes.length === 0) {
    clearAndAppend(list, [
      el("div", { className: "empty-state" }, [
        "No custom themes imported yet. Upload a Gitea theme .css file, paste CSS, or fetch one from a URL above.",
      ]),
    ])
    return
  }

  clearAndAppend(
    list,
    themes.map(t => {
      const applyBtn = el("button", { type: "button", className: "btn btn-primary btn-sm" }, ["Apply"])
      applyBtn.addEventListener("click", () => {
        void applyStateChange(d => {
          d.mode = "single"
          d.activeThemeId = t.id
        }).then(() => showToast(`Applied "${t.name}".`, "success"))
      })

      let refreshBtn: HTMLButtonElement | null = null
      if (t.sourceUrl) {
        const sourceUrl = t.sourceUrl
        refreshBtn = el("button", { type: "button", className: "btn btn-secondary btn-sm" }, ["Refresh URL"])
        refreshBtn.addEventListener("click", () => {
          refreshBtn!.disabled = true
          void fetchThemeFromUrl(sourceUrl)
            .then(res =>
              applyStateChange(d => {
                if (d.customThemes[t.id]) {
                  d.customThemes[t.id] = {
                    ...res.theme,
                    id: t.id,
                    importedAt: t.importedAt,
                    updatedAt: new Date().toISOString(),
                  }
                }
              })
            )
            .then(() => showToast(`Refreshed "${t.name}" from URL.`, "success"))
            .catch(err => showToast(err instanceof Error ? err.message : String(err), "error"))
            .finally(() => {
              if (refreshBtn) refreshBtn.disabled = false
            })
        })
      }

      const editBtn = el("button", { type: "button", className: "btn btn-secondary btn-sm" }, ["Edit CSS"])
      editBtn.addEventListener("click", () => openEditModal(t))

      const downloadBtn = el("button", { type: "button", className: "btn btn-secondary btn-sm" }, ["Export .css"])
      downloadBtn.addEventListener("click", () => {
        const slug = t.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom"
        downloadTextFile(`theme-${slug}.css`, t.css, "text/css")
      })

      const deleteBtn = el("button", { type: "button", className: "btn btn-danger btn-sm" }, ["Delete"])
      deleteBtn.addEventListener("click", () => {
        void applyStateChange(d => {
          delete d.customThemes[t.id]
          if (d.activeThemeId === t.id) d.activeThemeId = "theme-github-dark"
          if (d.autoLightThemeId === t.id) d.autoLightThemeId = "theme-github-light"
          if (d.autoDarkThemeId === t.id) d.autoDarkThemeId = "theme-github-dark"
        }).then(() => showToast(`Deleted "${t.name}".`, "info"))
      })

      return el("div", { className: "custom-item" }, [
        createSwatchStrip(t.swatches),
        el("div", { className: "custom-item-info" }, [
          el("div", { className: "custom-item-title" }, [t.name]),
          el("div", { className: "theme-card-meta" }, [
            el("span", { className: "pill" }, [t.colorScheme]),
            t.sourceUrl ? el("span", { className: "pill pill-accent" }, ["URL source"]) : null,
            t.warnings.length > 0 ? el("span", { className: "pill pill-warning" }, [`${t.warnings.length} warning(s)`]) : null,
          ]),
          t.warnings.length > 0
            ? el("div", { className: "custom-item-warnings" }, [t.warnings.join(" ")])
            : null,
        ]),
        el("div", { className: "row-actions" }, [applyBtn, refreshBtn, editBtn, downloadBtn, deleteBtn]),
      ])
    })
  )
}

function renderPersonalizeSection() {
  const layoutWrap = document.getElementById("layout-controls") as HTMLElement
  clearAndAppend(
    layoutWrap,
    LAYOUT_FIELDS.map(field => {
      const value = state.layout[field.key]
      const valueBadge = el("span", { className: `pill${value !== null ? " pill-accent" : ""}` }, [
        value !== null ? (field.unit === "px" ? `${value}px` : `${value} col`) : "Default",
      ])
      const range = el("input", {
        type: "range",
        className: "range-input",
        min: field.min,
        max: field.max,
        step: field.step,
        value: value !== null ? value : Math.round((field.min + field.max) / 2),
        "aria-label": field.label,
      }) as HTMLInputElement

      range.addEventListener("input", () => {
        const num = Number(range.value)
        valueBadge.textContent = field.unit === "px" ? `${num}px` : `${num} col`
        valueBadge.className = "pill pill-accent"
      })
      range.addEventListener("change", () => {
        const num = Number(range.value)
        void applyStateChange(d => {
          d.layout[field.key] = num
        })
      })

      const resetBtn = el("button", { type: "button", className: "btn btn-sm" }, ["Reset"])
      resetBtn.disabled = value === null
      resetBtn.addEventListener("click", () => {
        void applyStateChange(d => {
          d.layout[field.key] = null
        })
      })

      return el("div", { className: "layout-item" }, [
        el("div", { className: "layout-item-head" }, [
          el("span", { className: "layout-item-title" }, [field.label]),
          valueBadge,
        ]),
        el("div", { className: "layout-item-desc" }, [`${field.description} (${field.defaultHint})`]),
        el("div", { className: "layout-item-controls" }, [range, resetBtn]),
        el("div", { className: "meta-line" }, [field.cssVar]),
      ])
    })
  )

  const accentEnabled = document.getElementById("accent-enabled") as HTMLInputElement
  const accentPicker = document.getElementById("accent-color-picker") as HTMLInputElement
  const accentHex = document.getElementById("accent-color-hex") as HTMLInputElement
  const accentChips = document.getElementById("accent-chips") as HTMLElement

  accentEnabled.checked = state.overrides.accentEnabled
  accentPicker.value = state.overrides.accentColor
  accentHex.value = state.overrides.accentColor

  clearAndAppend(
    accentChips,
    ACCENT_CHIPS.map(c => {
      const dot = el("span", { className: "color-chip-dot" })
      dot.style.backgroundColor = c.hex
      const chip = el("button", { type: "button", className: "chip" }, [dot, c.label])
      chip.addEventListener("click", () => {
        void applyStateChange(d => {
          d.overrides.accentEnabled = true
          d.overrides.accentColor = c.hex
        })
      })
      return chip
    })
  )

  const radiusEnabled = document.getElementById("radius-enabled") as HTMLInputElement
  const radiusSlider = document.getElementById("radius-slider") as HTMLInputElement
  const radiusValueLabel = document.getElementById("radius-value-label") as HTMLElement
  radiusEnabled.checked = state.overrides.borderRadiusEnabled
  radiusSlider.value = String(state.overrides.borderRadiusPx)
  radiusValueLabel.textContent = `${state.overrides.borderRadiusPx}px`

  const uiFontInput = document.getElementById("ui-font-input") as HTMLInputElement
  const codeFontInput = document.getElementById("code-font-input") as HTMLInputElement
  uiFontInput.value = state.overrides.uiFont
  codeFontInput.value = state.overrides.codeFont

  clearAndAppend(
    document.getElementById("ui-font-chips") as HTMLElement,
    UI_FONT_CHIPS.map(font => {
      const btn = el("button", { type: "button", className: "chip" }, [font])
      btn.addEventListener("click", () => {
        void applyStateChange(d => {
          d.overrides.uiFont = `"${font}"`
        })
      })
      return btn
    })
  )
  clearAndAppend(
    document.getElementById("code-font-chips") as HTMLElement,
    CODE_FONT_CHIPS.map(font => {
      const btn = el("button", { type: "button", className: "chip" }, [font])
      btn.addEventListener("click", () => {
        void applyStateChange(d => {
          d.overrides.codeFont = `"${font}"`
        })
      })
      return btn
    })
  )

  const customCssInput = document.getElementById("custom-css-input") as HTMLTextAreaElement
  if (document.activeElement !== customCssInput) {
    customCssInput.value = state.overrides.customCss
  }
}

async function renderInstancesSection() {
  const list = document.getElementById("sites-list") as HTMLElement
  const browserApi = getBrowser()
  const themes = allConcreteThemes()
  const sites = Object.values(state.sites).sort((a, b) => {
    if (a.builtIn !== b.builtIn) return a.builtIn ? -1 : 1
    return a.hostname.localeCompare(b.hostname)
  })

  const rows: HTMLElement[] = []
  for (const site of sites) {
    const pattern = `${site.origin}/*`
    let hasPerm = site.builtIn
    if (!site.builtIn) {
      hasPerm = await browserApi.permissions.contains({ origins: [pattern] }).catch(() => false)
    }

    const enableInput = el("input", {
      type: "checkbox",
      "aria-label": `Enable on ${site.hostname}`,
    }) as HTMLInputElement
    enableInput.checked = site.enabled
    enableInput.addEventListener("change", () => {
      void applyStateChange(d => {
        if (d.sites[site.hostname]) d.sites[site.hostname].enabled = enableInput.checked
      })
    })

    const overrideSelect = el("select", {
      className: "input site-override-select",
      "aria-label": `Theme override for ${site.hostname}`,
    }) as HTMLSelectElement
    clearAndAppend(overrideSelect, [
      el("option", { value: "__global__" }, ["Use Global Theme"]),
      ...themes.map(t => el("option", { value: t.id }, [`Override: ${t.name}`])),
    ])
    overrideSelect.value = site.overrideTheme && site.activeThemeId ? site.activeThemeId : "__global__"
    overrideSelect.addEventListener("change", () => {
      void applyStateChange(d => {
        const s = d.sites[site.hostname]
        if (!s) return
        if (overrideSelect.value === "__global__") {
          s.overrideTheme = false
          delete s.mode
          delete s.activeThemeId
        } else {
          s.overrideTheme = true
          s.mode = "single"
          s.activeThemeId = overrideSelect.value
        }
      })
    })

    let permBtn: HTMLButtonElement | null = null
    if (!site.builtIn && !hasPerm) {
      permBtn = el("button", { type: "button", className: "btn btn-primary btn-sm" }, ["Grant Permission"])
      permBtn.addEventListener("click", () => {
        void browserApi.permissions.request({ origins: [pattern] }).then(granted => {
          if (granted) {
            void browserApi.runtime.sendMessage({ type: "sync-domains" }).catch(() => undefined)
            showToast(`Granted permission for ${site.origin}.`, "success")
            void renderInstancesSection()
          }
        })
      })
    }

    let removeBtn: HTMLButtonElement | null = null
    if (!site.builtIn) {
      removeBtn = el("button", { type: "button", className: "btn btn-danger btn-sm" }, ["Remove"])
      removeBtn.addEventListener("click", () => {
        void (async () => {
          await applyStateChange(d => {
            delete d.sites[site.hostname]
          })
          await browserApi.permissions.remove({ origins: [pattern] }).catch(() => false)
          await browserApi.runtime.sendMessage({ type: "sync-domains" }).catch(() => undefined)
          showToast(`Removed ${site.hostname}.`, "info")
        })()
      })
    }

    rows.push(
      el("div", { className: "site-card" }, [
        el("div", { className: "site-card-info" }, [
          el("div", { className: "site-card-host" }, [
            site.hostname,
            site.builtIn
              ? el("span", { className: "pill pill-accent" }, ["Built-in"])
              : el("span", { className: `pill ${hasPerm ? "pill-success" : "pill-warning"}` }, [
                  hasPerm ? "Permission granted" : "Permission missing",
                ]),
          ]),
          el("div", { className: "meta-line" }, [site.origin]),
        ]),
        el("div", { className: "site-card-actions" }, [
          overrideSelect,
          el("label", { className: "switch", title: "Enable on this instance" }, [
            enableInput,
            el("span", { className: "switch-track" }),
          ]),
          permBtn,
          removeBtn,
        ]),
      ])
    )
  }

  clearAndAppend(list, rows)
}

function renderAboutSection() {
  const version = getBrowser().runtime.getManifest().version
  ;(document.getElementById("sidebar-version") as HTMLElement).textContent = `v${version}`
  ;(document.getElementById("about-addon-version") as HTMLElement).textContent = version
  ;(document.getElementById("about-upstream-version") as HTMLElement).textContent = `v${manifest.upstreamVersion}`
  ;(document.getElementById("about-theme-count") as HTMLElement).textContent =
    `${manifest.themes.length} built-in concrete themes + ${manifest.autoPresets.length} auto presets + ${Object.keys(state.customThemes).length} imported custom themes`
}

function renderAll() {
  renderHeaderStatus()
  renderThemesSection()
  renderCustomThemesList()
  renderPersonalizeSection()
  void renderInstancesSection()
  renderAboutSection()
}

function switchSection(sectionId: string) {
  document.querySelectorAll<HTMLButtonElement>(".nav-item").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.section === sectionId)
  })
  document.querySelectorAll<HTMLElement>(".panel-section").forEach(sec => {
    sec.classList.toggle("hidden", sec.id !== `section-${sectionId}`)
  })
  pageTitleEl.textContent = SECTION_TITLES[sectionId] || "Dashboard"
  window.scrollTo({ top: 0 })
}

async function handleCssFiles(fileList: FileList | File[]) {
  const files = Array.from(fileList).filter(f => /\.css$/i.test(f.name) || f.type === "text/css")
  if (files.length === 0) {
    showToast("Please select one or more .css theme files.", "error")
    return
  }

  const contents = await Promise.all(
    files.map(async file => ({
      name: file.name,
      content: await file.text(),
    }))
  )

  const result = resolveMultiFileImport(contents)
  if (result.themes.length === 0) {
    showToast(result.warnings[0] || "No importable concrete theme CSS files were found.", "error")
    return
  }

  await applyStateChange(d => {
    for (const theme of result.themes) {
      d.customThemes[theme.id] = theme
    }
  })

  const banner = document.getElementById("auto-pair-banner") as HTMLElement
  if (result.autoPairs.length > 0) {
    const pair = result.autoPairs[0]
    const activatePairBtn = el("button", { type: "button", className: "btn btn-primary btn-sm" }, [
      `Activate "${pair.name}" Auto Pair`,
    ])
    activatePairBtn.addEventListener("click", () => {
      void applyStateChange(d => {
        d.mode = "auto"
        d.autoLightThemeId = pair.lightThemeId
        d.autoDarkThemeId = pair.darkThemeId
      }).then(() => {
        banner.classList.add("hidden")
        showToast(`Activated Auto Light/Dark pair "${pair.name}".`, "success")
      })
    })
    clearAndAppend(banner, [
      el("div", { className: "card-header" }, [
        el("div", {}, [
          el("div", { className: "card-title" }, [`Detected Auto Theme Pair: ${pair.name}`]),
          el("div", { className: "card-desc" }, [
            "Matched sibling Light and Dark CSS files automatically from the uploaded wrapper.",
          ]),
        ]),
        activatePairBtn,
      ]),
    ])
    banner.classList.remove("hidden")
  } else {
    banner.classList.add("hidden")
  }

  const warningText = result.warnings.length > 0 ? ` (${result.warnings.length} warning(s))` : ""
  showToast(`Imported ${result.themes.length} theme(s)${warningText}.`, "success")
}

function wireEvents() {
  document.querySelectorAll<HTMLButtonElement>(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => switchSection(btn.dataset.section || "themes"))
  })

  masterToggle.addEventListener("change", () => {
    void applyStateChange(d => {
      d.enabled = masterToggle.checked
    })
  })

  // Themes section
  document.getElementById("dash-mode-auto")?.addEventListener("click", () => {
    void applyStateChange(d => {
      d.mode = "auto"
    })
  })
  document.getElementById("dash-mode-single")?.addEventListener("click", () => {
    void applyStateChange(d => {
      d.mode = "single"
    })
  })
  document.getElementById("dash-auto-light")?.addEventListener("change", e => {
    const val = (e.target as HTMLSelectElement).value
    void applyStateChange(d => {
      d.mode = "auto"
      d.autoLightThemeId = val
    })
  })
  document.getElementById("dash-auto-dark")?.addEventListener("change", e => {
    const val = (e.target as HTMLSelectElement).value
    void applyStateChange(d => {
      d.mode = "auto"
      d.autoDarkThemeId = val
    })
  })
  document.getElementById("gallery-search")?.addEventListener("input", renderThemesSection)

  // Import section
  const dropZone = document.getElementById("drop-zone") as HTMLElement
  const fileInput = document.getElementById("css-file-input") as HTMLInputElement
  document.getElementById("browse-css-btn")?.addEventListener("click", e => {
    e.stopPropagation()
    fileInput.click()
  })
  dropZone.addEventListener("click", () => fileInput.click())
  dropZone.addEventListener("dragover", e => {
    e.preventDefault()
    dropZone.classList.add("dragover")
  })
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"))
  dropZone.addEventListener("drop", e => {
    e.preventDefault()
    dropZone.classList.remove("dragover")
    if (e.dataTransfer?.files) void handleCssFiles(e.dataTransfer.files)
  })
  fileInput.addEventListener("change", () => {
    if (fileInput.files) void handleCssFiles(fileInput.files)
    fileInput.value = ""
  })

  const importUrlBtn = document.getElementById("import-url-btn") as HTMLButtonElement
  const importUrlInput = document.getElementById("import-url-input") as HTMLInputElement
  const importUrlStatus = document.getElementById("import-url-status") as HTMLElement
  importUrlBtn.addEventListener("click", () => {
    const raw = importUrlInput.value.trim()
    if (!raw) {
      importUrlStatus.textContent = "Please enter an HTTPS CSS URL."
      return
    }
    importUrlBtn.disabled = true
    importUrlStatus.textContent = "Fetching theme CSS…"
    void fetchThemeFromUrl(raw)
      .then(res =>
        applyStateChange(d => {
          d.customThemes[res.theme.id] = res.theme
        }).then(() => {
          importUrlInput.value = ""
          importUrlStatus.textContent = `Imported "${res.theme.name}" (${res.theme.colorScheme}).`
          showToast(`Imported "${res.theme.name}" from URL.`, "success")
        })
      )
      .catch(err => {
        importUrlStatus.textContent = err instanceof Error ? err.message : String(err)
      })
      .finally(() => {
        importUrlBtn.disabled = false
      })
  })

  document.getElementById("import-paste-btn")?.addEventListener("click", () => {
    const nameInput = document.getElementById("paste-name-input") as HTMLInputElement
    const cssInput = document.getElementById("paste-css-input") as HTMLTextAreaElement
    const css = cssInput.value.trim()
    if (!css) {
      showToast("Paste some CSS before importing.", "error")
      return
    }
    const { theme } = createCustomThemeFromCss(css, nameInput.value.trim() || "Pasted Theme")
    if (nameInput.value.trim()) theme.name = nameInput.value.trim()
    void applyStateChange(d => {
      d.customThemes[theme.id] = theme
    }).then(() => {
      nameInput.value = ""
      cssInput.value = ""
      showToast(`Imported "${theme.name}".`, "success")
    })
  })
  document.getElementById("clear-paste-btn")?.addEventListener("click", () => {
    ;(document.getElementById("paste-name-input") as HTMLInputElement).value = ""
    ;(document.getElementById("paste-css-input") as HTMLTextAreaElement).value = ""
  })

  // Edit modal
  document.getElementById("edit-modal-close")?.addEventListener("click", closeEditModal)
  document.getElementById("edit-modal-cancel")?.addEventListener("click", closeEditModal)
  document.getElementById("edit-modal-save")?.addEventListener("click", () => {
    if (!editingThemeId) return
    const id = editingThemeId
    const name = (document.getElementById("edit-theme-name") as HTMLInputElement).value.trim()
    const css = (document.getElementById("edit-theme-css") as HTMLTextAreaElement).value
    const parsed = parseGiteaThemeCss(css, name || "Custom Theme")
    void applyStateChange(d => {
      if (!d.customThemes[id]) return
      d.customThemes[id] = {
        ...d.customThemes[id],
        name: name || parsed.name,
        colorScheme: parsed.colorScheme,
        css: parsed.css,
        swatches: parsed.swatches,
        warnings: parsed.warnings,
        updatedAt: new Date().toISOString(),
      }
    }).then(() => {
      closeEditModal()
      showToast("Updated custom theme.", "success")
    })
  })

  // Personalization
  document.querySelectorAll<HTMLButtonElement>("[data-layout-preset]").forEach(btn => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.layoutPreset as keyof typeof LAYOUT_PRESETS
      const preset: LayoutSettings = LAYOUT_PRESETS[key]
      if (!preset) return
      void applyStateChange(d => {
        d.layout = { ...preset }
      }).then(() => showToast(`Applied "${btn.textContent}" layout preset.`, "success"))
    })
  })

  const accentEnabled = document.getElementById("accent-enabled") as HTMLInputElement
  const accentPicker = document.getElementById("accent-color-picker") as HTMLInputElement
  const accentHex = document.getElementById("accent-color-hex") as HTMLInputElement
  accentEnabled.addEventListener("change", () => {
    void applyStateChange(d => {
      d.overrides.accentEnabled = accentEnabled.checked
    })
  })
  accentPicker.addEventListener("change", () => {
    accentHex.value = accentPicker.value
    void applyStateChange(d => {
      d.overrides.accentEnabled = true
      d.overrides.accentColor = accentPicker.value.toLowerCase()
    })
  })
  accentHex.addEventListener("change", () => {
    const val = accentHex.value.trim()
    if (/^#[0-9a-fA-F]{6}$/.test(val)) {
      void applyStateChange(d => {
        d.overrides.accentEnabled = true
        d.overrides.accentColor = val.toLowerCase()
      })
    } else {
      showToast("Enter a 6-digit hex color like #4493f8.", "error")
      accentHex.value = state.overrides.accentColor
    }
  })

  const radiusEnabled = document.getElementById("radius-enabled") as HTMLInputElement
  const radiusSlider = document.getElementById("radius-slider") as HTMLInputElement
  const radiusLabel = document.getElementById("radius-value-label") as HTMLElement
  radiusEnabled.addEventListener("change", () => {
    void applyStateChange(d => {
      d.overrides.borderRadiusEnabled = radiusEnabled.checked
    })
  })
  radiusSlider.addEventListener("input", () => {
    radiusLabel.textContent = `${radiusSlider.value}px`
  })
  radiusSlider.addEventListener("change", () => {
    void applyStateChange(d => {
      d.overrides.borderRadiusEnabled = true
      d.overrides.borderRadiusPx = Number(radiusSlider.value)
    })
  })

  document.getElementById("ui-font-input")?.addEventListener("change", e => {
    void applyStateChange(d => {
      d.overrides.uiFont = (e.target as HTMLInputElement).value.trim()
    })
  })
  document.getElementById("code-font-input")?.addEventListener("change", e => {
    void applyStateChange(d => {
      d.overrides.codeFont = (e.target as HTMLInputElement).value.trim()
    })
  })
  document.getElementById("apply-custom-css-btn")?.addEventListener("click", () => {
    const val = (document.getElementById("custom-css-input") as HTMLTextAreaElement).value
    void applyStateChange(d => {
      d.overrides.customCss = val
    }).then(() => showToast("Applied custom CSS snippet.", "success"))
  })
  document.getElementById("clear-custom-css-btn")?.addEventListener("click", () => {
    ;(document.getElementById("custom-css-input") as HTMLTextAreaElement).value = ""
    void applyStateChange(d => {
      d.overrides.customCss = ""
    }).then(() => showToast("Cleared custom CSS snippet.", "info"))
  })

  // Instances
  const addSiteForm = document.getElementById("add-site-form") as HTMLFormElement
  const newSiteInput = document.getElementById("new-site-input") as HTMLInputElement
  const addSiteStatus = document.getElementById("add-site-status") as HTMLElement
  addSiteForm.addEventListener("submit", e => {
    e.preventDefault()
    const normalized = normalizeInstanceOrigin(newSiteInput.value)
    if (!normalized) {
      addSiteStatus.textContent = "Please enter a valid http:// or https:// host (e.g. https://git.example.com)."
      return
    }
    const browserApi = getBrowser()
    addSiteStatus.textContent = "Requesting browser permission…"
    void (async () => {
      const granted =
        normalized.hostname === "gitea.com"
          ? true
          : await browserApi.permissions.request({ origins: [normalized.matchPattern] })
      if (!granted) {
        addSiteStatus.textContent = "Permission was declined. The instance was not added."
        return
      }
      await applyStateChange(d => {
        d.sites[normalized.hostname] = {
          hostname: normalized.hostname,
          origin: normalized.origin,
          builtIn: normalized.hostname === "gitea.com",
          enabled: true,
          overrideTheme: false,
        }
      })
      await browserApi.runtime.sendMessage({ type: "sync-domains" }).catch(() => undefined)
      newSiteInput.value = ""
      addSiteStatus.textContent = `Enabled on ${normalized.origin}.`
      showToast(`Added instance ${normalized.hostname}.`, "success")
    })()
  })

  // Backup & Reset
  document.getElementById("export-backup-btn")?.addEventListener("click", () => {
    const date = new Date().toISOString().slice(0, 10)
    downloadTextFile(`gitea-github-theme-backup-${date}.json`, exportBackupJson(state), "application/json")
    showToast("Backup exported.", "success")
  })
  const backupInput = document.getElementById("backup-file-input") as HTMLInputElement
  document.getElementById("import-backup-btn")?.addEventListener("click", () => backupInput.click())
  backupInput.addEventListener("change", () => {
    const file = backupInput.files?.[0]
    backupInput.value = ""
    if (!file) return
    void file.text().then(async text => {
      try {
        const imported = parseBackupJson(text)
        await saveState(imported)
        state = imported
        renderAll()
        await getBrowser().runtime.sendMessage({ type: "sync-domains" }).catch(() => undefined)
        showToast("Backup restored successfully.", "success")
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), "error")
      }
    })
  })
  document.getElementById("reset-all-btn")?.addEventListener("click", () => {
    if (!window.confirm("Reset all settings, overrides, custom domains, and imported themes to defaults?")) return
    void (async () => {
      const fresh = createDefaultState()
      await saveState(fresh)
      state = fresh
      renderAll()
      await getBrowser().runtime.sendMessage({ type: "sync-domains" }).catch(() => undefined)
      showToast("All settings reset to defaults.", "info")
    })()
  })

  // Keep Dashboard synced if changed from popup or another tab
  getBrowser().storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && STORAGE_KEY in changes) {
      void loadState().then(next => {
        state = next
        renderAll()
      })
    }
  })
}

async function init() {
  const [loadedState, loadedManifest] = await Promise.all([loadState(), loadBundledManifest()])
  state = loadedState
  manifest = loadedManifest
  wireEvents()
  renderAll()
}

void init()
