import { useNavigation } from 'nitro-ui-navigation'
import type { StackNavigationProp } from 'nitro-ui-navigation'

/** Every screen on the phone. Panels act on the session that opened them (`key`). */
export type Routes = {
  Chat: undefined
  More: { key: string }
  Model: { key: string }
  NewSession: { cwd?: string } | undefined
  PlanReview: { key: string }
  Elicit: { key: string }
  Goals: undefined
  GoalNew: undefined
  Settings: undefined
  Git: { key: string }
  Ship: { key: string }
  Branches: { key: string }
  Checklist: { key: string }
  FeatureMap: { key: string }
  FixAll: { key: string }
  Tasks: { key: string }
  Memories: { key: string }
  Trophies: undefined
}

export type Nav = StackNavigationProp<Routes>
export const useNav = () => useNavigation<Nav>()
