import { useEffect, useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { Linking } from 'nitro-ui-core'
import { openAppSettings } from '../platform'
import { pushController, useNotifyAccess } from '../store/boot'
import { useApp, useStore } from '../store/context'
import { setPref, usePrefs, type ThemePref } from '../store/prefs'
import { useTheme } from '../theme'
import { Glass } from '../ui/Button'
import { Glyph } from '../ui/Glyph'
import { Icon } from '../ui/Icon'
import { GlassChip, GlassKey, GlassSegmented, KEY, Page, PageLabel } from '../ui/Page'
import { Tap } from '../ui/Tap'
import { Txt } from '../ui/Txt'
import { linkLine } from './link-line'

export const APP_VERSION = '0.1.0'

const THEMES: readonly { id: ThemePref; label: string }[] = [
  { id: 'system', label: 'Match phone' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
]

const ON_OFF: readonly { id: 'on' | 'off'; label: string }[] = [
  { id: 'on', label: 'On' },
  { id: 'off', label: 'Off' },
]

const KINDS: readonly { key: 'notifyDone' | 'notifyAsk' | 'notifySound'; label: string }[] = [
  { key: 'notifyDone', label: 'Finished' },
  { key: 'notifyAsk', label: 'Needs you' },
  { key: 'notifySound', label: 'Sound' },
]

/** Pushes (on, what for, with a sound) and GG's sounds while the app is open. */
function Notifications({ shown }: { shown: boolean }) {
  const t = useTheme()
  const prefs = usePrefs()
  const access = useNotifyAccess()
  // Back from the phone's Settings, or just opened: permission may have changed.
  useEffect(() => {
    if (shown) void pushController()?.refresh()
  }, [shown])
  const blocked = access === 'denied' || access === 'restricted'
  return (
    <>
      <PageLabel>Notifications</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.md }}>
        <GlassSegmented label="Notifications" value={prefs.notify ? 'on' : 'off'} options={ON_OFF} onChange={(v) => setPref('notify', v === 'on')} />
        <Txt variant="meta" tone="textSecondary" layout={{ paddingHorizontal: t.space.xs }}>A push when a run finishes or GG needs your answer, even with the app closed. What it says stays sealed until it reaches this phone.</Txt>
        {prefs.notify && blocked ? (
          <View layout={{ gap: t.space.sm }}>
            <Txt variant="meta" tone="textSecondary" layout={{ paddingHorizontal: t.space.xs }}>Notifications are turned off for GG Coder in the phone's Settings.</Txt>
            <GlassKey label="Open Settings" onPress={openAppSettings} />
          </View>
        ) : prefs.notify && access === 'undetermined' ? (
          <GlassKey label="Allow notifications" onPress={() => void pushController()?.ask()} />
        ) : prefs.notify ? (
          <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm }}>
            {KINDS.map((k) => (
              <GlassChip key={k.key} label={k.label} on={prefs[k.key]} onPress={() => setPref(k.key, !prefs[k.key])} />
            ))}
          </View>
        ) : null}
      </View>

      <PageLabel>Sounds</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.md }}>
        <GlassSegmented label="Sounds in the app" value={prefs.sounds ? 'on' : 'off'} options={ON_OFF} onChange={(v) => setPref('sounds', v === 'on')} />
        <Txt variant="meta" tone="textSecondary" layout={{ paddingHorizontal: t.space.xs }}>A chime in the app when a run finishes or GG needs you. Quiet while the phone is on silent.</Txt>
      </View>
    </>
  )
}

/** Settings, one of Home's pages: the computer this phone steers, notifications, the theme, and what the app is. */
export function SettingsPage({ shown }: { shown: boolean }) {
  const t = useTheme()
  const store = useStore()
  const prefs = usePrefs()
  const machine = useApp((s) => s.machine)
  const link = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const line = linkLine({ link, linkReason })
  const name = machine?.name ?? 'Your computer'

  const unpair = async () => {
    setBusy(true)
    await store.unpair()
  }

  return (
    <Page title="SETTINGS" shown={shown}>
      <PageLabel>Computer</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.md }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md }}>
          <View layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} style={{ cornerRadius: KEY / 2 }}>
            <Glass />
            <Icon name="monitor" size={20} tone="bright" />
          </View>
          <View layout={{ flex: 1, gap: 2 }}>
            <Txt variant="title" tone="bright" numberOfLines={1}>{name}</Txt>
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
              <Glyph status={line.status} size={12} />
              <Txt variant="meta" tone="textDim" numberOfLines={1} layout={{ flexShrink: 1 }}>{store.inDemo ? 'The demo: nothing reaches a computer' : line.text}</Txt>
            </View>
          </View>
        </View>
        {store.inDemo ? (
          <GlassKey label="Leave the demo" onPress={() => void unpair()} busy={busy} />
        ) : confirm ? (
          <View layout={{ gap: t.space.sm }}>
            <Txt variant="meta" tone="textSecondary" layout={{ paddingHorizontal: t.space.xs }}>{`Unpair from ${name}? You'll scan a new code to pair again.`}</Txt>
            <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
              <GlassKey label="Keep" onPress={() => setConfirm(false)} flex />
              <GlassKey label="Unpair" danger onPress={() => void unpair()} busy={busy} flex />
            </View>
          </View>
        ) : (
          <GlassKey label="Unpair this phone" danger onPress={() => setConfirm(true)} />
        )}
      </View>

      <Notifications shown={shown} />

      <PageLabel>Theme</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter }}>
        <GlassSegmented label="Theme" value={prefs.theme} options={THEMES} onChange={(v) => setPref('theme', v)} />
      </View>

      <PageLabel>About</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.xs }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', minHeight: KEY }}>
          <Txt variant="read" tone="text" layout={{ flex: 1 }}>{`GG Coder ${APP_VERSION}`}</Txt>
          <Tap onPress={() => void Linking.openURL('https://github.com/KenKaiii/gg-framework').catch(() => {})} label="GG Coder on GitHub" layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, paddingHorizontal: t.space.sm }}>
            <Txt variant="body" tone="textSecondary">GitHub</Txt>
            <Icon name="chevronRight" size={14} tone="textDim" />
          </Tap>
        </View>
        <Txt variant="caption" tone="textDim">Icons: Solar by 480 Design, CC BY 4.0.</Txt>
      </View>
    </Page>
  )
}
