import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from 'nitro-ui-renderer'
import type { FontAsset } from 'nitro-ui-renderer'
import { Accessible } from './Accessible.nitro'
import { DotCanvas } from './DotCanvas.nitro'
import { Frost } from './Frost.nitro'
import { Glass } from './Glass.nitro'
import { KeyboardDock } from './KeyboardDock.nitro'
import { RichText } from './RichText.nitro'
import { WebPage } from './WebPage.nitro'
import type { AccessibleRole } from './types/AccessibleRole'
import type { TextRun } from './types/TextRun'

export interface RichTextProps extends Omit<SharedViewProps, 'children'> {
  runs: TextRun[]
  fontSize?: number
  lineHeightMultiple?: number
  color?: ColorValue
  linkColor?: ColorValue
  codeBackground?: ColorValue
  monoFont?: FontAsset
  selectable?: boolean
  numberOfLines?: number
  onLinkPress?: (url: string) => void
  /** Added text wipes in word by word and cools from `heatColor`. */
  ink?: boolean
  heatColor?: ColorValue
}

export interface WebPageProps extends Omit<SharedViewProps, 'children'> {
  html: string
  scrollEnabled?: boolean
  onContentHeight?: (height: number) => void
}

export interface DotCanvasProps extends Omit<SharedViewProps, 'children'> {
  dots: number[]
}

export interface KeyboardDockProps extends SharedViewProps {
  gap?: number
  /** The list beside it runs underneath: it is inset by the dock's height, so its last rows rest above the dock. */
  under?: boolean
  /** A tap landed outside the dock; it reaches what's there too. */
  onTapOutside?: () => void
}

export interface GlassProps extends Omit<SharedViewProps, 'children'> {
  dark: boolean
  /** Corner radius; leave out for a capsule. */
  radius?: number
}

export interface FrostProps extends Omit<SharedViewProps, 'children'> {
  tint: ColorValue
  edge: 'top' | 'bottom'
}

export interface AccessibleProps extends SharedViewProps {
  isElement?: boolean
  label?: string
  hint?: string
  value?: string
  role?: AccessibleRole
  selected?: boolean
  disabled?: boolean
  expanded?: boolean
  hidden?: boolean
  modal?: boolean
  onActivate?: () => void
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    GGRichText: { view: RichText; props: RichTextProps }
    GGAccessible: { view: Accessible; props: AccessibleProps }
    GGKeyboardDock: { view: KeyboardDock; props: KeyboardDockProps }
    GGWebPage: { view: WebPage; props: WebPageProps }
    GGDotCanvas: { view: DotCanvas; props: DotCanvasProps }
    GGFrost: { view: Frost; props: FrostProps }
    GGGlass: { view: Glass; props: GlassProps }
  }
}

/** Styled, selectable text runs (markdown paragraphs, headings, inline code, links). */
export const RichTextView = registerView('GGRichText', () => new RichText(), {
  ...viewPropsSetters,
  runs: (v, runs) => { v.runs = runs },
  fontSize: (v, size) => { v.fontSize = size ?? 16 },
  lineHeightMultiple: (v, m) => { v.lineHeightMultiple = m ?? 0 },
  color: (v, c) => { v.color = c === undefined ? 0x000000ff : processColor(c) },
  linkColor: (v, c) => { v.linkColor = c === undefined ? 0x000000ff : processColor(c) },
  codeBackground: (v, c) => { v.codeBackground = c === undefined ? 0x00000010 : processColor(c) },
  monoFont: (v, f) => { v.monoFont = f },
  selectable: (v, s) => { v.selectable = s ?? true },
  numberOfLines: (v, n) => { v.numberOfLines = n ?? 0 },
  onLinkPress: (v, cb) => { v.onLinkPress = cb },
  ink: (v, on) => { v.ink = on ?? false },
  heatColor: (v, c) => { v.heatColor = c === undefined ? 0 : processColor(c) },
})

/** A container with a label, role and state for VoiceOver and TalkBack. */
export const AccessibleView = registerView('GGAccessible', () => new Accessible(), {
  ...viewPropsSetters,
  isElement: (v, e) => { v.isElement = e ?? false },
  label: (v, l) => { v.label = l },
  hint: (v, h) => { v.hint = h },
  value: (v, x) => { v.value = x },
  role: (v, r) => { v.role = r ?? 'none' },
  selected: (v, s) => { v.selected = s ?? false },
  disabled: (v, d) => { v.disabled = d ?? false },
  expanded: (v, e) => { v.expanded = e },
  hidden: (v, h) => { v.hidden = h ?? false },
  modal: (v, m) => { v.modal = m ?? false },
  onActivate: (v, cb) => { v.onActivate = cb },
})

/** Keeps its content above the software keyboard, tracked natively: no JavaScript work per keyboard frame. */
export const KeyboardDockView = registerView('GGKeyboardDock', () => new KeyboardDock(), {
  ...viewPropsSetters,
  gap: (v, g) => { v.gap = g ?? 0 },
  under: (v, u) => { v.under = u ?? false },
  onTapOutside: (v, cb) => { v.onTapOutside = cb },
})

/** A static HTML page: no page JavaScript, no network, links in the browser. Reports its height. */
export const WebPageView = registerView('GGWebPage', () => new WebPage(), {
  ...viewPropsSetters,
  html: (v, html) => { v.html = html },
  scrollEnabled: (v, s) => { v.scrollEnabled = s ?? false },
  onContentHeight: (v, cb) => { v.onContentHeight = cb },
})

/** A Dot face's dots, drawn natively in one pass. */
export const DotCanvasView = registerView('GGDotCanvas', () => new DotCanvas(), {
  ...viewPropsSetters,
  dots: (v, d) => { v.dots = d ?? [] },
})

/** A blur of what scrolls behind a floating header or message box, growing toward the screen's edge; it adds no colour. Touches pass through. */
export const FrostView = registerView('GGFrost', () => new Frost(), {
  ...viewPropsSetters,
  tint: (v, c) => { v.tint = processColor(c) },
  edge: (v, e) => { v.fromBottom = e === 'bottom' },
})

/** The system's glass as a control's surface (Liquid Glass on iOS 26, a thin material before). A background: touches pass through. */
export const GlassView = registerView('GGGlass', () => new Glass(), {
  ...viewPropsSetters,
  dark: (v, d) => { v.dark = d ?? true },
  radius: (v, r) => { v.radius = r ?? -1 },
})
