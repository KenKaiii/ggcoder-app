// A reply's ```html block as a static page (desktop CodePreview.tsx): the same policy, so
// nothing loads from the network and no script runs, on the theme's own surface.

/** Inline styles and data: media only; no network, no forms, no base. */
export const HTML_PREVIEW_POLICY = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "media-src data:",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ')

export interface PageBase {
  scheme: 'dark' | 'light'
  background: string
  text: string
  /** Body padding in px; a chart draws edge to edge. */
  padding?: number
}

/** The page's whole document: the policy first, then the theme's base, then the reply's HTML. */
export function htmlPreviewDocument(html: string, base: PageBase): string {
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${HTML_PREVIEW_POLICY}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<style>html{color-scheme:${base.scheme};background:${base.background};color:${base.text};-webkit-text-size-adjust:100%}body{margin:0;padding:${base.padding ?? 12}px;font-family:-apple-system,system-ui,sans-serif;overflow-wrap:anywhere}img,svg,video{max-width:100%;height:auto}</style>`,
    '</head><body>',
    html,
    '</body></html>',
  ].join('')
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Text set into markup. */
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!)
