import { useCallback, useEffect, useRef, useState } from 'react'
import { View, type ViewProps } from 'nitro-ui-renderer'
import { Platform } from 'nitro-ui-core'
import { A11y, AccessibleView } from 'app-ggtext'
import { clipboard, haptic, onDeepLink, scanQR } from '../platform'
import { DemoLink } from '../demo/demo-link'
import { demoTarget } from '../demo/threads'
import { DEV } from '../debug/dev'
import { linkDeps, pushController } from '../store/boot'
import { useStore } from '../store/context'
import { useTheme } from '../theme'
import { NotePill } from '../ui/LinkPill'
import { Txt } from '../ui/Txt'
import { PhoneLink, parsePairing, type Credentials } from '../wire/link'
import { pairNote } from './onboarding-flow'

export type PairState =
  | { kind: 'idle' }
  | { kind: 'pairing'; machine: string }
  | { kind: 'failed'; message: string }
  | { kind: 'paired'; machine: string }

const PHONE_NAME = Platform.OS === 'android' ? 'Android phone' : 'iPhone'

/**
 * Pairing with a computer: scan the code the desktop shows (Settings › Remote › Phone), paste it, or open
 * its link. It listens for links from the moment onboarding opens, and `onStart` says one has come in.
 * Pairing keeps a key in the Keychain.
 */
export function usePairing(reason: string | null, onStart: () => void) {
  const store = useStore()
  const [state, setState] = useState<PairState>(reason ? { kind: 'failed', message: reason } : { kind: 'idle' })
  const active = useRef<PhoneLink | null>(null)

  const pair = useCallback(
    (code: string) => {
      onStart()
      let payload
      try {
        payload = parsePairing(code, Date.now())
      } catch (err) {
        haptic('error')
        setState({ kind: 'failed', message: err instanceof Error ? err.message : String(err) })
        return
      }
      active.current?.stop()
      const link = PhoneLink.pair(linkDeps, payload, PHONE_NAME, Platform.OS)
      active.current = link
      setState({ kind: 'pairing', machine: payload.name })
      const offPaired = link.onPaired((creds: Credentials) => {
        haptic('success')
        offPaired()
        offStatus()
        active.current = null
        setState({ kind: 'paired', machine: payload.name })
        store.adoptPairing(creds, link)
        // The one time the app asks to notify: right after the first pairing.
        void pushController()?.askOnce()
      })
      const offStatus = link.onStatus((s) => {
        if (s !== 'refused' && s !== 'unpaired') return
        haptic('error')
        offPaired()
        offStatus()
        active.current = null
        setState({ kind: 'failed', message: link.reason ?? "Your computer didn't accept this code." })
      })
      link.start()
    },
    [store, onStart],
  )

  const demo = useCallback(
    (url?: string) => {
      active.current?.stop()
      active.current = null
      const link = new DemoLink()
      setState({ kind: 'paired', machine: link.machine.name })
      store.startDemo(link)
      const target = url ? demoTarget(url) : null
      if (target) void store.openSession({ ...target, mode: 'code' })
    },
    [store],
  )

  useEffect(
    () =>
      onDeepLink((url) => {
        if (url.startsWith('ggcoder://pair')) pair(url)
        // Development builds: `xcrun simctl openurl booted ggcoder://demo` opens the demo.
        else if (DEV && url.startsWith('ggcoder://demo')) demo(url)
      }),
    [pair, demo],
  )
  useEffect(() => () => active.current?.stop(), [])

  const scan = async () => {
    try {
      const code = await scanQR('Point the camera at the code on your computer.')
      if (code) pair(code)
    } catch (err) {
      setState({ kind: 'failed', message: err instanceof Error ? err.message : String(err) })
    }
  }

  const paste = () => {
    const text = clipboard.get()
    if (!text) {
      setState({ kind: 'failed', message: 'Nothing to paste. Copy the link first.' })
      return
    }
    pair(text)
  }

  const cancel = () => {
    active.current?.stop()
    active.current = null
    setState({ kind: 'idle' })
  }

  return { state, scan, paste, cancel, demo }
}

/** How the pairing is going, as the app's floating pill: it comes with a code, stays on a failure, and leaves when there's nothing to say. */
export function PairPill({ state, layout }: { state: PairState; layout: NonNullable<ViewProps['layout']> }) {
  const t = useTheme()
  const note = pairNote(state)
  const [shown, setShown] = useState(note)
  const [leaving, setLeaving] = useState(false)
  const text = note?.text ?? null
  const mood = note?.mood ?? null
  useEffect(() => {
    if (note) {
      A11y.announce(note.text)
      setShown(note)
      setLeaving(false)
      return
    }
    setLeaving(true)
    const gone = setTimeout(() => {
      setShown(null)
      setLeaving(false)
    }, t.motion.mediumMs)
    return () => clearTimeout(gone)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, mood, t.motion.mediumMs])
  if (!shown) return null
  return <NotePill note={shown} leaving={leaving} layout={layout} />
}

/** Onboarding's Pair step: where to find the code. How the pairing is going is the pill's to say. */
export function PairContent() {
  const t = useTheme()
  return (
    <View layout={{ alignItems: 'center', gap: t.space.sm, width: '100%', maxWidth: 250 }}>
      <AccessibleView isElement role="header" label="Pair with your computer">
        <Txt variant="large" tone="bright" textAlign="center">Pair with your computer</Txt>
      </AccessibleView>
      <Txt variant="read" tone="textMuted" textAlign="center">
        On your computer, open GG Coder, go to Settings › Remote › Phone, and choose Show code.
      </Txt>
    </View>
  )
}
