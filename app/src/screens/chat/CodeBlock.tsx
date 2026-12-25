import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ScrollView, ScrollViewContent, Text, View } from 'nitro-ui-renderer'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { languageLabel, lineNumbers } from '../../markdown/code-language'
import { CODE_MOUNT_LINES, codeLines } from '../../markdown/collapse'
import { clipboard, haptic } from '../../platform'
import { useTheme } from '../../theme'
import { over } from '../../theme/tokens'
import { Icon } from '../../ui/Icon'
import type { IconName } from '../../ui/icons'
import { QuietLink } from '../../ui/QuietLink'
import { contentKey, useRememberedToggle } from '../../ui/remembered'
import { monoRuns } from '../../ui/runs'
import { monoWidth } from '../../ui/mono-width'
import { Tap } from '../../ui/Tap'

const CLEAR = 'rgba(0,0,0,0)'
/** 13pt code on 19pt lines (desktop .code-block pre). */
const CODE_PT = 13
const CODE_LEADING = 19 / 13
/** Cascadia's advance at GGText's code size (code runs draw at 0.92 of the font size). */
const ADVANCE_PT = (1200 / 2048) * 0.92 * CODE_PT

/** A quiet key in a code head (desktop .code-btn): an icon and a word, washed while pressed. */
export function CodeKey({ icon, label, spoken, pressed, onPress }: { icon?: IconName; label: string; spoken?: string; pressed?: boolean; onPress: () => void }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} label={spoken ?? label} {...(pressed !== undefined ? { selected: pressed } : {})} layout={{ justifyContent: 'center' }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 26, paddingHorizontal: 6 }} style={{ cornerRadius: t.radius.inline, ...(pressed ? { background: t.c.washStrong } : {}) }}>
        {icon ? <Icon name={icon} size={12} color={pressed ? t.c.text : t.c.textMuted} /> : null}
        <Text fontSize={13} lineHeight={16} color={pressed ? t.c.text : t.c.textMuted}>{label}</Text>
      </View>
    </Tap>
  )
}

/** Two or three tabs in a code head (desktop .code-seg): a hairline ring, the chosen one washed. */
export function CodeTabs<T extends string>({ tabs, value, onChange }: { tabs: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
      {tabs.map((tab) => {
        const on = tab.id === value
        return (
          <Tap key={tab.id} onPress={() => onChange(tab.id)} role="tab" selected={on} label={tab.label} layout={{ justifyContent: 'center', paddingHorizontal: 1 }}>
            <View layout={{ height: 26, paddingHorizontal: 8, justifyContent: 'center', borderWidth: 1 }} style={{ cornerRadius: t.radius.inline, borderColor: on ? t.c.hairline : CLEAR, ...(on ? { background: t.c.washStrong } : {}) }}>
              <Text fontSize={13} lineHeight={16} color={on ? t.c.text : t.c.textMuted}>{tab.label}</Text>
            </View>
          </Tap>
        )
      })}
    </View>
  )
}

/** Copy, then "Copied" for a moment. */
export function useCopy(text: string): [boolean, () => void] {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(id)
  }, [copied])
  return [
    copied,
    () => {
      clipboard.set(text.replace(/\n$/, ''))
      haptic('success')
      setCopied(true)
    },
  ]
}

/**
 * A code card's frame (desktop .code-block): the field with a hairline ring, a head with the
 * file name, the language pill and its keys over a hairline, then what it holds.
 */
export function CodeFrame({ tag, filename, keys, copyText, children }: { tag: string; filename?: string | undefined; keys?: ReactNode; copyText: string; children: ReactNode }) {
  const t = useTheme()
  const [copied, copy] = useCopy(copyText)
  return (
    <AccessibleView label={filename ? `${filename}, ${tag}` : `${tag} code`}>
      <View layout={{ borderWidth: 1, overflow: 'hidden' }} style={{ background: t.c.field, cornerRadius: t.radius.code, borderColor: t.c.hairline }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, minHeight: 44, paddingLeft: t.space.md, paddingRight: t.space.xs }}>
          <View layout={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: t.space.sm, rowGap: t.space.xs, paddingVertical: t.space.sm }}>
            {filename ? <Text font={t.mono} fontSize={t.type.code} lineHeight={18} color={t.c.text} numberOfLines={2} layout={{ maxWidth: '100%' }}>{filename}</Text> : null}
            <View layout={{ minHeight: 18, maxWidth: '100%', paddingHorizontal: 6, justifyContent: 'center' }} style={{ background: t.c.washStrong, cornerRadius: t.radius.pill }}>
              <Text fontSize={13} fontWeight="medium" lineHeight={16} color={t.c.textSecondary} numberOfLines={1}>{tag}</Text>
            </View>
          </View>
          {keys}
          <CodeKey icon={copied ? 'check' : 'copy'} label={copied ? 'Copied' : 'Copy'} spoken={copied ? 'Copied' : 'Copy code'} onPress={copy} />
        </View>
        <View layout={{ height: 1 }} style={{ background: t.c.hairline }} />
        {children}
      </View>
    </AccessibleView>
  )
}

/** Code lines in the code ink: one view for a run of lines, so unwrapped code stays one native label. */
function CodeText({ text, color }: { text: string; color: string }) {
  const t = useTheme()
  return <RichTextView runs={monoRuns([{ text: text || ' ', color }])} fontSize={CODE_PT} lineHeightMultiple={CODE_LEADING} monoFont={t.mono} codeBackground={CLEAR} color={color} />
}

/**
 * Numbered code lines on a wash (desktop .code-scroll). Unwrapped (the phone's default) the numbers
 * stay put while the code scrolls sideways; wrapped, each line is its own row. A dump past
 * CODE_MOUNT_LINES shows its head until "Show all"; the choice outlives a recycled row.
 */
export function CodeLines({ text, wrapped }: { text: string; wrapped: boolean }) {
  const t = useTheme()
  const lines = useMemo(() => codeLines(text), [text])
  const [showAll, setShowAll] = useRememberedToggle(lines.length > CODE_MOUNT_LINES ? contentKey('code', text) : null, false)
  const cut = !showAll && lines.length > CODE_MOUNT_LINES
  const shown = cut ? lines.slice(0, CODE_MOUNT_LINES) : lines
  const numbers = useMemo(() => lineNumbers(shown.length), [shown.length])
  const gutter = Math.ceil((numbers[0]?.length ?? 1) * ADVANCE_PT)
  return (
    <View layout={{ paddingTop: t.space.sm, paddingBottom: cut ? 0 : t.space.sm }} style={{ background: over(t.c.wash, t.c.field) }}>
      {wrapped ? (
        shown.map((line, i) => (
          <View key={i} layout={{ flexDirection: 'row', gap: t.space.sm, paddingLeft: t.space.sm, paddingRight: t.space.md }}>
            <View layout={{ width: gutter }}>
              <CodeText text={numbers[i]!} color={t.c.textMuted} />
            </View>
            <View layout={{ flex: 1 }}>
              <CodeText text={line} color={t.c.textSecondary} />
            </View>
          </View>
        ))
      ) : (
        <View layout={{ flexDirection: 'row', paddingLeft: t.space.sm }}>
          <View layout={{ width: gutter, marginRight: t.space.sm }} isUserInteractionEnabled={false}>
            <CodeText text={numbers.join('\n')} color={t.c.textMuted} />
          </View>
          <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 1, flexDirection: 'row' }}>
            <ScrollViewContent layout={{ flexDirection: 'row', paddingRight: t.space.md, width: monoWidth(shown.join('\n'), CODE_PT) + t.space.md }}>
              <CodeText text={shown.join('\n')} color={t.c.textSecondary} />
            </ScrollViewContent>
          </ScrollView>
        </View>
      )}
      {cut && <QuietLink label={`Show all ${lines.length} lines`} onPress={() => setShowAll(true)} layout={{ marginLeft: t.space.sm + gutter + t.space.sm }} />}
    </View>
  )
}

/** A fenced code block (desktop CodeBlock): the head with Wrap and Copy over numbered lines. */
export function CodeBlock({ lang, text, filename }: { lang: string; text: string; filename?: string | undefined }) {
  const [wrapped, setWrapped] = useState(false)
  return (
    <CodeFrame
      tag={languageLabel(lang)}
      filename={filename}
      copyText={text}
      keys={<CodeKey icon="wrap" label="Wrap" spoken="Wrap lines" pressed={wrapped} onPress={() => setWrapped(!wrapped)} />}
    >
      <CodeLines text={text} wrapped={wrapped} />
    </CodeFrame>
  )
}
