// The road from a phone with no computer to a paired one: Welcome, then access (the camera), then Pair.
import type { PermissionState } from '../platform'
import type { PillNote } from '../ui/LinkPill'
import type { PairState } from './Pair'

export type OnboardingStep = 'welcome' | 'access' | 'pair'

/** After Welcome comes the access step, unless the camera is already allowed. */
export function stepAfterWelcome(camera: PermissionState): OnboardingStep {
  return camera === 'granted' ? 'pair' : 'access'
}

/** The keys under each step. The value is also what the dock swaps on: a new value fades the old keys out. */
export type DockKey = 'welcome' | 'access:allow' | 'access:settings' | 'access:continue' | 'pair:ready' | 'pair:busy' | 'pair:done'

export function dockFor(step: OnboardingStep, pairing: 'idle' | 'pairing' | 'failed' | 'paired', camera: PermissionState): DockKey {
  if (step === 'welcome') return 'welcome'
  if (step === 'access') {
    // Ask while unanswered; once refused only Settings can turn it on; allowed or locked, move on.
    if (camera === 'undetermined') return 'access:allow'
    return camera === 'denied' ? 'access:settings' : 'access:continue'
  }
  if (pairing === 'pairing') return 'pair:busy'
  return pairing === 'paired' ? 'pair:done' : 'pair:ready'
}

/** What the camera row says under its name. */
/** What the pill says about a pairing: at work on it, pleased with it, or why it failed. Nothing while idle. */
export function pairNote(state: PairState): PillNote | null {
  if (state.kind === 'pairing') return { text: `Pairing with ${state.machine}…`, tint: 'butter', mood: 'working' }
  if (state.kind === 'paired') return { text: `Paired with ${state.machine}`, tint: 'sage', mood: 'done' }
  if (state.kind === 'failed') return { text: state.message, tint: 'grey', mood: 'failed' }
  return null
}

export function cameraLine(camera: PermissionState): string {
  if (camera === 'granted') return 'On. Ready to scan the pairing code.'
  if (camera === 'denied') return 'Off. Turn it on in Settings to scan the code.'
  if (camera === 'restricted') return 'Restricted on this phone. You can paste the code instead.'
  return 'Scans the pairing code on your computer.'
}
