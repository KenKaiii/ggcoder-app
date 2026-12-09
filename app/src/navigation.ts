import { useNavigation } from 'nitro-ui-navigation'
import type { StackNavigationProp } from 'nitro-ui-navigation'

/** Every screen on the phone. Sheets act on the session that opened them (`key`). */
export type Routes = {
  /** Where the app opens: your computer, the captains and the channels. */
  Home: undefined
  /** The open thread (the store's current session). */
  Chat: undefined
  More: { key: string }
  Model: { key: string }
  PlanReview: { key: string }
  Elicit: { key: string }
  Settings: undefined
  /** Every question Play's captains and coders wait on. */
  NeedsYou: undefined
  NewChannel: undefined
  /** A channel's projects, watchers, Rename and Remove. */
  Channel: { id: string }
}

export type Nav = StackNavigationProp<Routes>
export const useNav = () => useNavigation<Nav>()
