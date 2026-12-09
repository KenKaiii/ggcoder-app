import { useState } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { Linking } from 'nitro-ui-core'
import { useNav } from '../navigation'
import { useApp, useStore } from '../store/context'
import { setPref, usePrefs, type MotionPref, type ThemePref } from '../store/prefs'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Glyph } from '../ui/Glyph'
import { Screen } from '../ui/Screen'
import { SectionLabel } from '../ui/SectionLabel'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'
import { linkLine } from './link-line'

export const APP_VERSION = '0.1.0'

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  const t = useTheme()
  return (
    <View layout={{ gap: t.space.xs }}>
      <Txt variant="body" tone="text">{label}</Txt>
      <View layout={{ flexDirection: 'row', gap: t.space.xs, padding: 3 }} style={{ background: t.c.wash, cornerRadius: t.radius.pill }}>
        {options.map((o) => (
          <Tap key={o.id} onPress={() => onChange(o.id)} label={`${label}: ${o.label}`} role="button" selected={value === o.id} layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 38 }} style={{ cornerRadius: t.radius.pill, ...(value === o.id ? { background: t.c.washStrong } : {}) }}>
            <Txt variant="meta" tone={value === o.id ? 'bright' : 'textSecondary'}>{o.label}</Txt>
          </Tap>
        ))}
      </View>
    </View>
  )
}

/** This phone: the computer it's paired with, how it looks and moves, and Unpair. */
export function SettingsScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const prefs = usePrefs()
  const machine = useApp((s) => s.machine)
  const link = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const paired = useApp((s) => s.paired)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const line = linkLine({ link, linkReason })

  const unpair = async () => {
    setBusy(true)
    nav.popToTop()
    await store.unpair()
  }

  return (
    <Screen edges={['bottom']}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ padding: t.space.gutter, gap: t.space.lg }}>
          <View layout={{ gap: t.space.sm }}>
            <SectionLabel>Computer</SectionLabel>
            <Txt variant="title" tone="bright">{machine?.name ?? 'Your computer'}</Txt>
            <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
              <Glyph status={line.status} />
              <Txt variant="meta" tone="textDim" layout={{ flex: 1 }}>{line.text}</Txt>
            </View>
            {store.inDemo ? (
              <>
                <Txt variant="caption" tone="textDim">The demo: sample threads on this phone, nothing reaches a computer.</Txt>
                <Button label="Leave the demo" onPress={() => void unpair()} busy={busy} layout={{ alignSelf: 'flex-start' }} />
              </>
            ) : (
              <>
            {paired && <Txt variant="caption" tone="textDim">{`Through ${paired.relay.replace(/^wss?:\/\//, '')}. Only encrypted messages pass through it.`}</Txt>}
            {confirm ? (
              <View layout={{ gap: t.space.sm }}>
                <Txt variant="meta" tone="textSecondary">{`Unpair from ${machine?.name ?? 'this computer'}? To use it again you'll scan a new code on the computer.`}</Txt>
                <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
                  <Button label="Keep paired" onPress={() => setConfirm(false)} layout={{ flex: 1 }} />
                  <Button label="Unpair" kind="danger" onPress={() => void unpair()} busy={busy} layout={{ flex: 1 }} />
                </View>
              </View>
            ) : (
              <Button label="Unpair this phone" kind="danger" onPress={() => setConfirm(true)} layout={{ alignSelf: 'flex-start' }} />
            )}
              </>
            )}
          </View>

          <View layout={{ gap: t.space.md }}>
            <SectionLabel>Look and feel</SectionLabel>
            <Choice<ThemePref>
              label="Theme"
              value={prefs.theme}
              options={[
                { id: 'system', label: 'Match phone' },
                { id: 'dark', label: 'Dark' },
                { id: 'light', label: 'Light' },
              ]}
              onChange={(v) => setPref('theme', v)}
            />
            <Choice<MotionPref>
              label="Motion"
              value={prefs.motion}
              options={[
                { id: 'system', label: 'Full' },
                { id: 'reduced', label: 'Reduced' },
              ]}
              onChange={(v) => setPref('motion', v)}
            />
            <Txt variant="caption" tone="textDim">Reduced holds the splash still, and new words appear without the coral fade. Your phone's Reduce Motion setting does the same.</Txt>
            <Choice<'on' | 'off'>
              label="Haptics"
              value={prefs.haptics ? 'on' : 'off'}
              options={[
                { id: 'on', label: 'On' },
                { id: 'off', label: 'Off' },
              ]}
              onChange={(v) => setPref('haptics', v === 'on')}
            />
          </View>

          <View layout={{ gap: t.space.sm }}>
            <SectionLabel>About</SectionLabel>
            <Txt variant="meta" tone="textSecondary">{`GG Coder ${APP_VERSION}`}</Txt>
            <Txt variant="caption" tone="textDim">Your computer runs the agents. This phone only steers them, end-to-end encrypted.</Txt>
            <Txt variant="caption" tone="textDim">Icons: Solar Icons by 480 Design, under CC BY 4.0.</Txt>
            <Button label="GG Coder on GitHub" kind="text" onPress={() => void Linking.openURL('https://github.com/KenKaiii/gg-framework').catch(() => {})} layout={{ alignSelf: 'flex-start' }} />
          </View>
        </ScrollViewContent>
      </ScrollView>
    </Screen>
  )
}
