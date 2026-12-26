// SPDX-License-Identifier: Apache-2.0
// Safe DOM creation helpers (no innerHTML / unsafe HTML parsing — AMO compliant).

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | boolean | number | undefined>,
  children?: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === undefined || val === false) continue
      if (key === "className") {
        node.className = String(val)
      } else if (key === "textContent") {
        node.textContent = String(val)
      } else if (val === true) {
        node.setAttribute(key, "")
      } else {
        node.setAttribute(key, String(val))
      }
    }
  }
  if (children) {
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue
      node.append(typeof child === "string" ? document.createTextNode(child) : child)
    }
  }
  return node
}

export function clearAndAppend(parent: Element, children: Array<Node | string | null | undefined | false>): void {
  const nodes: Array<Node | string> = []
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue
    nodes.push(child)
  }
  parent.replaceChildren(...nodes)
}

export function createSwatchStrip(colors: {
  body: string
  surface: string
  nav: string
  primary: string
}): HTMLElement {
  const strip = el("div", { className: "swatch-strip", "aria-hidden": "true" })
  const items = [
    ["bg", colors.body],
    ["nav", colors.nav],
    ["surface", colors.surface],
    ["primary", colors.primary],
  ] as const
  for (const [role, color] of items) {
    const seg = el("span", { className: `swatch-seg swatch-${role}` })
    seg.style.backgroundColor = color
    strip.append(seg)
  }
  return strip
}

export function createSwatchDots(colors: {
  body: string
  surface: string
  primary: string
}): HTMLElement {
  const wrap = el("span", { className: "swatch-dots", "aria-hidden": "true" })
  for (const color of [colors.body, colors.surface, colors.primary]) {
    const dot = el("span", { className: "swatch-dot" })
    dot.style.backgroundColor = color
    wrap.append(dot)
  }
  return wrap
}
