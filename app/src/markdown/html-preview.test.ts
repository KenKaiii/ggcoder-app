import { describe, expect, test } from 'bun:test'
import { escapeHtml, HTML_PREVIEW_POLICY, htmlPreviewDocument } from './html-preview'

describe('html preview', () => {
  test('puts the policy ahead of the page, so nothing loads or runs', () => {
    const doc = htmlPreviewDocument('<script>alert(1)</script><img src="https://x.test/a.png">', { scheme: 'dark', background: '#16171c', text: '#dfe5eb' })
    expect(doc.indexOf(HTML_PREVIEW_POLICY)).toBeGreaterThan(0)
    expect(doc.indexOf(HTML_PREVIEW_POLICY)).toBeLessThan(doc.indexOf('<script>'))
    expect(HTML_PREVIEW_POLICY).toContain("default-src 'none'")
    expect(HTML_PREVIEW_POLICY).not.toContain('script-src')
    expect(doc).toContain('color-scheme:dark;background:#16171c;color:#dfe5eb')
  })

  test('escapes text set into markup', () => {
    expect(escapeHtml(`<b class="x">Tom & 'Jo'</b>`)).toBe('&lt;b class=&quot;x&quot;&gt;Tom &amp; &#39;Jo&#39;&lt;/b&gt;')
  })
})
