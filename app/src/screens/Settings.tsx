import { useEffect, useRef, useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { Linking } from 'nitro-ui-core'
import { openAppSettings } from '../platform'
import { pushController, useNotifyAccess } from '../store/boot'
import { useApp, useStore } from '../store/context'
import { setPref, usePrefs, type ThemePref } from '../store/prefs'
import { useTheme } from '../theme'
import { Glass } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { LINK_TINT, StatusPill, type PillNote } from '../ui/LinkPill'
import { Arrive, Fold } from '../ui/Motion'
import { GlassKey, GlassRow, GlassSegmented, GlassSwitchRow, GlassValueRow, KEY, Page, PageLabel } from '../ui/Page'
import { useSpringLayout } from '../ui/spring'
import { Txt } from '../ui/Txt'
import { linkLine, linkNote } from './link-line'

export const APP_VERSION = '0.1.0'

type Tab = 'computer' | 'alerts' | 'app'

const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'computer', label: 'Computer' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'app', label: 'App' },
]

const THEMES: readonly { id: ThemePref; label: string }[] = [
  { id: 'system', label: 'Match phone' },
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
]

/** A note under a group: what its settings mean, lined up with the rows' words. */
function Footnote({ children }: { children: string }) {
  const t = useTheme()
  return <Txt variant="meta" tone="textMuted" layout={{ paddingHorizontal: t.space.lg }}>{children}</Txt>
}

/** The computer this phone steers: its name and the link as the app's pill, and unpairing. */
function ComputerTab() {
  const t = useTheme()
  const store = useStore()
  const machine = useApp((s) => s.machine)
  const link = useApp((s) => s.link)
  const linkReason = useApp((s) => s.linkReason)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = machine?.name ?? 'Your computer'
  const note = linkNote({ link, linkedOnce: true })
  const pill: PillNote = store.inDemo
    ? { text: 'Demo', tint: 'grey', mood: 'idle' }
    : note
      ? { text: note.text, tint: LINK_TINT[note.kind], mood: note.mood }
      : { text: 'Not paired', tint: 'grey', mood: 'asleep' }
  // The pill says it in a word; anything but connected also says why.
  const why = store.inDemo ? 'The demo: nothing reaches a computer.' : link === 'online' ? null : linkLine({ link, linkReason }).text

  const unpair = async () => {
    setBusy(true)
    await store.unpair()
  }

  return (
    <>
      <PageLabel>This phone steers</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, padding: t.space.md, overflow: 'hidden' }} style={{ cornerRadius: t.radius.composer }}>
          <Glass radius={t.radius.composer} />
          <View layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} style={{ cornerRadius: KEY / 2 }}>
            <Glass />
            <Icon name="monitor" size={20} tone="bright" />
          </View>
          <View layout={{ flex: 1, gap: t.space.sm, alignItems: 'flex-start' }}>
            <Txt variant="title" tone="bright" numberOfLines={1}>{name}</Txt>
            <StatusPill note={pill} />
          </View>
        </View>
        {why ? <Footnote>{why}</Footnote> : null}
      </View>

      <PageLabel>Pairing</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        {store.inDemo ? (
          <GlassKey label="Leave the demo" onPress={() => void unpair()} busy={busy} />
        ) : confirm ? (
          <>
            <Footnote>{`Unpair from ${name}? You'll scan a new code to pair again.`}</Footnote>
            <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
              <GlassKey plain label="Keep" onPress={() => setConfirm(false)} flex />
              <GlassKey label="Unpair" danger onPress={() => void unpair()} busy={busy} flex />
            </View>
          </>
        ) : (
          <GlassKey label="Unpair this phone" danger onPress={() => setConfirm(true)} />
        )}
      </View>
    </>
  )
}

/** Pushes to the lock screen (on, what for, with a sound), and the app's own chimes while it's open. */
function AlertsTab({ shown }: { shown: boolean }) {
  const t = useTheme()
  const prefs = usePrefs()
  const access = useNotifyAccess()
  // Back from the phone's Settings, or just opened: permission may have changed.
  useEffect(() => {
    if (shown) void pushController()?.refresh()
  }, [shown])
  const blocked = access === 'denied' || access === 'restricted'
  const allowed = prefs.notify && !blocked && access !== 'undetermined'
  return (
    <>
      <PageLabel>Push notifications</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        <GlassSwitchRow label="Notifications" detail="Even with the app closed" on={prefs.notify} onChange={(on) => setPref('notify', on)} />
        <Fold present={prefs.notify && blocked}>
          <View layout={{ gap: t.space.sm }}>
            <Footnote>Notifications are turned off for GG Coder in the phone's Settings.</Footnote>
            <GlassKey label="Open Settings" onPress={openAppSettings} />
          </View>
        </Fold>
        <Fold present={prefs.notify && access === 'undetermined'}>
          <GlassKey label="Allow notifications" onPress={() => void pushController()?.ask()} />
        </Fold>
        <Fold present={allowed}>
          <View layout={{ gap: t.space.sm }}>
            <GlassSwitchRow label="Run finished" detail="When a run ends" on={prefs.notifyDone} onChange={(on) => setPref('notifyDone', on)} />
            <GlassSwitchRow label="Needs you" detail="When GG asks you something" on={prefs.notifyAsk} onChange={(on) => setPref('notifyAsk', on)} />
            <GlassSwitchRow label="Play a sound" detail="With each notification" on={prefs.notifySound} onChange={(on) => setPref('notifySound', on)} />
          </View>
        </Fold>
        <Footnote>What a notification says stays sealed until it reaches this phone.</Footnote>
      </View>

      <PageLabel>In the app</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        <GlassSwitchRow label="Chimes" detail="When a run finishes or GG needs you. Quiet while the phone is on silent." on={prefs.sounds} onChange={(on) => setPref('sounds', on)} />
      </View>
    </>
  )
}

/** How the app looks, and what it is. */
function AppTab() {
  const t = useTheme()
  const prefs = usePrefs()
  return (
    <>
      <PageLabel>Theme</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter }}>
        <GlassSegmented label="Theme" value={prefs.theme} options={THEMES} onChange={(v) => setPref('theme', v)} />
      </View>

      <PageLabel>About</PageLabel>
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        <GlassValueRow icon="phone" label="GG Coder" value={`Version ${APP_VERSION}`} />
        <GlassRow icon="globe" label="GitHub" detail="KenKaiii/gg-framework" onPress={() => void Linking.openURL('https://github.com/KenKaiii/gg-framework').catch(() => {})} />
        <Footnote>Icons: Solar by 480 Design, CC BY 4.0.</Footnote>
      </View>
    </>
  )
}

/** Settings, one of Home's pages, in three tabs: the computer this phone steers, alerts, and the app itself. */
export function SettingsPage({ shown }: { shown: boolean }) {
  const t = useTheme()
  const [tab, setTab] = useState<Tab>('computer')
  const spring = useSpringLayout()
  // The first tab just shows; a tab picked after that rises in as its page's height springs.
  const switched = useRef(false)
  const pick = (next: Tab) => {
    if (next === tab) return
    switched.current = true
    spring.run(() => setTab(next))
  }
  return (
    <Page title="SETTINGS" shown={shown}>
      <View ref={spring.ref} layout={{ paddingHorizontal: t.space.gutter }}>
        <GlassSegmented label="Settings" value={tab} options={TABS} onChange={pick} tabs />
      </View>
      <Arrive id={tab} fresh={switched.current}>
        {tab === 'computer' ? <ComputerTab /> : tab === 'alerts' ? <AlertsTab shown={shown} /> : <AppTab />}
      </Arrive>
    </Page>
  )
}
