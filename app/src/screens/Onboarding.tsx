import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnimationCurve, View, useSafeAreaInsets, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView } from 'app-ggtext'
import { cameraAccess, haptic, onAppActive, openAppSettings, requestCamera } from '../platform'
import { motionReduced, useReducedMotion } from '../store/prefs'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import type { CritterMood } from '../ui/dot-critter'
import { DotFace } from '../ui/DotFace'
import { keyHit, MIN_HIT } from '../ui/key-sizes'
import { useSwap } from '../ui/Motion'
import { useRootHeight, useRootWidth } from '../ui/screen-size'
import { Txt } from '../ui/Txt'
import { AccessContent } from './Access'
import { dockFor, stepAfterWelcome, type DockKey, type OnboardingStep } from './onboarding-flow'
import { PairContent, PairPill, usePairing } from './Pair'
import { orbitAt, welcomeCast, type CastMember } from './welcome-cast'

const NAME = 'GG Coder'
/** The keys' room under every step: a row of quiet keys over the main one. Kept whole, so the main key never moves. */
const DOCK_GAP = 4
const DOCK_HEIGHT = MIN_HIT + DOCK_GAP + keyHit('lg')
/** How long a yes stays on screen before the next thing: the camera's tick, the paired critters. */
const BEAT_MS = 650

/**
 * What a phone with no computer shows, over the app: Welcome, then access, then Pair, on one screen whose
 * critters swirl on behind. Each step's words and keys sink out and the next rise in; once paired the
 * critters cheer and the whole screen fades into Home. Every launch casts nine new critters, no two alike.
 */
export function OnboardingScreen({ reason, paired, onGone }: { reason: string | null; paired: boolean; onGone: () => void }) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const host = useRef<ViewRef>(null)
  const [cast] = useState(() => welcomeCast(Date.now()))
  // A computer that turned this phone away lands on Pair, where the reason shows.
  const [step, setStep] = useState<OnboardingStep>(reason ? 'pair' : 'welcome')
  const [camera, setCamera] = useState(cameraAccess)
  // The camera was just allowed: its tick shows for a beat under the same keys, then Pair.
  const [held, setHeld] = useState(false)
  const asking = useRef(false)
  const beat = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const toPair = useCallback(() => setStep('pair'), [])
  const pairing = usePairing(reason, toPair)

  // Settings can change the camera's answer while the app is away.
  useEffect(() => onAppActive(() => setCamera(cameraAccess())), [])
  useEffect(() => () => clearTimeout(beat.current), [])

  // Fades in (it can open over the app, after Unpair) and, once paired, out.
  useLayoutEffect(() => {
    const v = host.current
    if (!v || motionReduced()) return
    v.opacity = 0
    const id = setTimeout(() => {
      v.animate(t.motion.mediumMs / 1000, AnimationCurve.EaseOut, () => {
        v.opacity = 1
      }).startAnimation()
    }, 0)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!paired) return
    const v = host.current
    if (!v || motionReduced()) {
      onGone()
      return
    }
    let gone: ReturnType<typeof setTimeout> | undefined
    const cheer = setTimeout(() => {
      v.animate(t.motion.mediumMs / 1000, AnimationCurve.EaseOut, () => {
        v.opacity = 0
      }).startAnimation()
      gone = setTimeout(onGone, t.motion.mediumMs)
    }, BEAT_MS)
    return () => {
      clearTimeout(cheer)
      clearTimeout(gone)
    }
  }, [paired, onGone, t.motion.mediumMs])

  const allow = async () => {
    if (asking.current) return
    asking.current = true
    const now = await requestCamera().catch(() => cameraAccess())
    setCamera(now)
    if (now !== 'granted') {
      asking.current = false
      return
    }
    haptic('success')
    setHeld(true)
    beat.current = setTimeout(() => {
      asking.current = false
      setHeld(false)
      setStep((s) => (s === 'access' ? 'pair' : s))
    }, BEAT_MS)
  }

  const content = useSwap(step)
  const dock = useSwap<DockKey>(held ? 'access:allow' : dockFor(step, pairing.state.kind, camera))
  const mood: CritterMood | null = paired || pairing.state.kind === 'paired' ? 'done' : pairing.state.kind === 'pairing' ? 'working' : null
  const dockBottom = insets.bottom + t.space.lg

  const quiet = (label: string, onPress: () => void, hint?: string) => <Button label={label} kind="text" onPress={onPress} {...(hint ? { hint } : {})} />
  const keys: Record<DockKey, { quiet?: ReactNode; main?: ReactNode }> = {
    welcome: {
      main: <Button label="Get connected" kind="primary" size="lg" onPress={() => setStep(stepAfterWelcome(cameraAccess()))} hint="Pairs this phone with GG Coder on your computer" />,
    },
    'access:allow': {
      quiet: quiet('Not now', toPair, 'You can paste the pairing code instead of scanning it'),
      main: <Button label="Allow camera" kind="primary" icon="camera" size="lg" onPress={() => void allow()} />,
    },
    'access:settings': {
      quiet: quiet('Not now', toPair, 'You can paste the pairing code instead of scanning it'),
      main: <Button label="Open Settings" kind="primary" icon="settings" size="lg" onPress={openAppSettings} hint="Turn the camera on for GG Coder, then come back" />,
    },
    'access:continue': {
      main: <Button label="Continue" kind="primary" size="lg" onPress={toPair} />,
    },
    'pair:ready': {
      quiet: quiet('Paste code', pairing.paste, 'Pairs with a link you copied from your computer'),
      main: <Button label="Scan code" kind="primary" icon="camera" size="lg" onPress={() => void pairing.scan()} />,
    },
    'pair:busy': {
      main: <Button label="Cancel" size="lg" onPress={pairing.cancel} />,
    },
    'pair:done': {},
  }
  const shownKeys = keys[dock.shown]

  return (
    <View ref={host} layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} style={{ background: t.c.glass }}>
      <CritterField cast={cast} mood={mood} bottom={dockBottom + DOCK_HEIGHT} />
      <View layout={{ flex: 1, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
        <View ref={content.ref} layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: t.space.gutter }}>
          {content.shown === 'welcome' ? <WelcomeContent /> : content.shown === 'access' ? <AccessContent camera={camera} /> : <PairContent />}
        </View>
        <View ref={dock.ref} layout={{ height: DOCK_HEIGHT, gap: DOCK_GAP, justifyContent: 'flex-end', paddingHorizontal: t.space.gutter, marginBottom: dockBottom }}>
          <View layout={{ height: MIN_HIT, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: t.space.lg }}>{shownKeys.quiet}</View>
          <View layout={{ height: keyHit('lg') }}>{shownKeys.main}</View>
        </View>
      </View>
      <PairPill state={pairing.state} layout={{ bottom: dockBottom + DOCK_HEIGHT + t.space.sm }} />
    </View>
  )
}

/** The name and one line. */
function WelcomeContent() {
  const t = useTheme()
  return (
    <View layout={{ alignItems: 'center', gap: t.space.sm }}>
      <AccessibleView isElement role="header" label={NAME}>
        <Txt variant="display" tone="bright">{NAME}</Txt>
      </AccessibleView>
      <View layout={{ maxWidth: 220 }}>
        <Txt variant="title" tone="textMuted" fontWeight="regular" textAlign="center">Handling all your projects from your phone</Txt>
      </View>
    </View>
  )
}

/** How long each stretch of the swirl is: short enough that straight stretches read as a curve. */
const STRETCH_MS = 600

/**
 * The critters, swirling clockwise round the words, over everything but the keys. Each rides the ring at
 * its own distance and sways as it goes; the swirl carries on untouched from step to step. `mood` puts
 * them all in one mood: at work while pairing, pleased once paired. Under Reduce Motion they stay put.
 */
function CritterField({ cast, mood, bottom }: { cast: readonly CastMember[]; mood: CritterMood | null; bottom: number }) {
  const reduced = useReducedMotion()
  const width = useRootWidth()
  const height = useRootHeight() - bottom
  const views = useRef(new Map<string, ViewRef>())
  // How far round they are, kept across a resize.
  const clock = useRef(0)

  useEffect(() => {
    // Each is laid out where it starts; the swirl moves it from there.
    const place = (m: CastMember, v: ViewRef, ms: number) => {
      const [from, to] = [orbitAt(m, 0), orbitAt(m, ms)]
      v.setTranslation((to.x - from.x) * width, (to.y - from.y) * height, 0)
      v.setRotation(to.turn)
    }
    const each = (run: (m: CastMember, v: ViewRef) => void) => {
      for (const m of cast) {
        const v = views.current.get(m.id)
        if (v) run(m, v)
      }
    }
    each((m, v) => place(m, v, clock.current))
    if (reduced) return
    const stretch = () => {
      clock.current += STRETCH_MS
      const ms = clock.current
      each((m, v) => v.animate(STRETCH_MS / 1000, AnimationCurve.Linear, () => place(m, v, ms)).startAnimation())
    }
    stretch()
    const timer = setInterval(stretch, STRETCH_MS)
    return () => clearInterval(timer)
  }, [cast, reduced, width, height])

  return (
    <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom }} isUserInteractionEnabled={false}>
      {cast.map((m) => {
        const start = orbitAt(m, 0)
        return (
          <View
            key={m.id}
            ref={(v) => {
              if (v) views.current.set(m.id, v)
              else views.current.delete(m.id)
            }}
            layout={{ position: 'absolute', left: start.x * width - m.size / 2, top: start.y * height - m.size / 2, width: m.size, height: m.size }}
          >
            <DotFace critter={m.critter} size={m.size} mood={mood ?? m.mood} live seed={m.id} />
          </View>
        )
      })}
    </View>
  )
}
