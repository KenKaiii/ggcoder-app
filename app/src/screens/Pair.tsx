import { useCallback, useEffect, useRef, useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { Platform } from 'nitro-ui-core'
import { clipboard, haptic, onDeepLink, scanQR } from '../platform'
import { linkDeps } from '../store/boot'
import { useStore } from '../store/context'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'
import { Screen } from '../ui/Screen'
import { Txt } from '../ui/Txt'
import { PhoneLink, parsePairing, type Credentials } from '../wire/link'

type Step =
  | { kind: 'idle' }
  | { kind: 'pairing'; machine: string }
  | { kind: 'failed'; message: string }

const PHONE_NAME = Platform.OS === 'android' ? 'Android phone' : 'iPhone'

/**
 * First run: scan the code the desktop shows (Settings › Remote › Phone),
 * paste it, or open its link. Pairing keeps a key in the Keychain.
 */
export function PairScreen({ reason }: { reason: string | null }) {
  const t = useTheme()
  const store = useStore()
  const [step, setStep] = useState<Step>(reason ? { kind: 'failed', message: reason } : { kind: 'idle' })
  const active = useRef<PhoneLink | null>(null)

  const pair = useCallback(
    (code: string) => {
      let payload
      try {
        payload = parsePairing(code, Date.now())
      } catch (err) {
        haptic('error')
        setStep({ kind: 'failed', message: err instanceof Error ? err.message : String(err) })
        return
      }
      active.current?.stop()
      const link = PhoneLink.pair(linkDeps, payload, PHONE_NAME, Platform.OS)
      active.current = link
      setStep({ kind: 'pairing', machine: payload.name })
      const offPaired = link.onPaired((creds: Credentials) => {
        haptic('success')
        offPaired()
        offStatus()
        active.current = null
        store.adoptPairing(creds, link)
      })
      const offStatus = link.onStatus((s) => {
        if (s !== 'refused' && s !== 'unpaired') return
        haptic('error')
        offPaired()
        offStatus()
        active.current = null
        setStep({ kind: 'failed', message: link.reason ?? "Your computer didn't accept this code." })
      })
      link.start()
    },
    [store],
  )

  useEffect(() => onDeepLink((url) => url.startsWith('ggcoder://pair') && pair(url)), [pair])
  useEffect(() => () => active.current?.stop(), [])

  const scan = async () => {
    try {
      const code = await scanQR('Point the camera at the code on your computer.')
      if (code) pair(code)
    } catch (err) {
      setStep({ kind: 'failed', message: err instanceof Error ? err.message : String(err) })
    }
  }

  const paste = () => {
    const text = clipboard.get()
    if (!text) {
      setStep({ kind: 'failed', message: 'The clipboard is empty. Copy the link from your computer first.' })
      return
    }
    pair(text)
  }

  const cancel = () => {
    active.current?.stop()
    active.current = null
    setStep({ kind: 'idle' })
  }

  const pairing = step.kind === 'pairing'
  return (
    <Screen>
      <View layout={{ flex: 1, paddingHorizontal: t.space.gutter, justifyContent: 'center', gap: t.space.xxl }}>
        <View layout={{ gap: t.space.sm }}>
          <Txt variant="large" tone="bright">Pair with your computer</Txt>
          <Txt variant="read" tone="textSecondary">
            On your computer, open GG Coder, go to Settings › Remote › Phone, and choose Show code.
          </Txt>
        </View>
        {pairing && <Notice status="run" text={`Pairing with ${step.machine}…`} tone="text" />}
        {step.kind === 'failed' && <Notice status="bad" text={step.message} tone="error" />}
      </View>
      <View layout={{ paddingHorizontal: t.space.gutter, paddingBottom: t.space.lg, gap: t.space.md }}>
        {pairing ? (
          <Button label="Cancel" onPress={cancel} />
        ) : (
          <>
            <Button label="Scan code" kind="primary" icon="camera" onPress={() => void scan()} layout={{ height: 52 }} />
            <Button label="Paste code" icon="paste" onPress={paste} layout={{ height: 52 }} hint="Pairs with a link you copied from your computer" />
          </>
        )}
      </View>
    </Screen>
  )
}
