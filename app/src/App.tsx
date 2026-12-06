import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AnimationCurve,
  GestureRecognizerState,
  PanGestureRecognizer,
  TapGestureRecognizer,
  View,
  useSafeAreaInsets,
  type ViewRef,
} from 'nitro-ui-renderer'
import { createStackNavigator, NavigationContainer } from 'nitro-ui-navigation'
import { AccessibleView, type Accessible } from 'app-ggtext'
import { useNav, type Routes } from './navigation'
import { createAppStore } from './store/boot'
import { StoreProvider, useApp, useStore } from './store/context'
import { useReducedMotion } from './store/prefs'
import { OPEN_ON_LAUNCH } from './debug/openOnLaunch'
import { useTheme } from './theme'
import { ChatScreen } from './screens/chat/Chat'
import { Drawer } from './screens/Drawer'
import { ElicitScreen } from './screens/Elicit'
import { GoalNewScreen, GoalsScreen } from './screens/Goals'
import { ModelSheet } from './screens/ModelSheet'
import { MoreSheet } from './screens/More'
import { NewSessionSheet } from './screens/NewSession'
import { PairScreen } from './screens/Pair'
import { PlanReviewScreen } from './screens/PlanReview'
import { SettingsScreen } from './screens/Settings'
import { BranchesScreen, GitScreen, ShipScreen } from './screens/panels/Git'
import { ChecklistScreen, FeatureMapScreen, FixAllScreen, MemoriesScreen, TasksScreen, TrophiesScreen } from './screens/panels/Project'

const Stack = createStackNavigator<Routes>()
const DRAWER_WIDTH_FRACTION = 0.84
const DRAWER_MAX = 380
/** Closed, the drawer sits this far left: past its widest, so it's off every screen. */
const DRAWER_HIDDEN_X = -DRAWER_MAX - 16

/** The chat, with the drawer sliding over it from the left. */
function Shell() {
  const t = useTheme()
  const nav = useNav()
  const insets = useSafeAreaInsets()
  const reduced = useReducedMotion()
  const panel = useRef<Accessible>(null)
  const scrim = useRef<ViewRef>(null)
  const [open, setOpen] = useState(false)

  const slide = useCallback(
    (to: boolean) => {
      const p = panel.current
      const s = scrim.current
      if (!p || !s) return
      const apply = () => {
        p.setTranslation(to ? 0 : DRAWER_HIDDEN_X, 0, 0)
        s.opacity = to ? 1 : 0
      }
      if (reduced) apply()
      else p.animate(0.2, AnimationCurve.EaseOut, apply).startAnimation()
    },
    [reduced],
  )

  useEffect(() => slide(open), [open, slide])

  const scrimTap = useMemo(() => {
    const tap = new TapGestureRecognizer()
    tap.onTap = () => setOpen(false)
    return [tap]
  }, [])

  // Swipe the drawer back to the left to close it.
  const swipe = useMemo(() => {
    const pan = new PanGestureRecognizer()
    pan.gestureRecognizerShouldBegin = (r, v) => {
      const d = r.translation(v)
      return d.x < 0 && Math.abs(d.x) > Math.abs(d.y)
    }
    pan.onPan = (r, v) => {
      const p = panel.current
      if (!p) return
      const x = Math.min(0, r.translation(v).x)
      if (r.state === GestureRecognizerState.Changed) p.setTranslation(x, 0, 0)
      if (r.state === GestureRecognizerState.Ended || r.state === GestureRecognizerState.Cancelled) {
        const fast = r.velocity(v).x < -400
        if (fast || x < DRAWER_HIDDEN_X / 3) setOpen(false)
        else slide(true)
      }
    }
    return [pan]
  }, [slide])

  const go = (fn: () => void) => {
    setOpen(false)
    fn()
  }

  const store = useStore()
  const link = useApp((s) => s.link)
  const openedAtLaunch = useRef(false)
  useEffect(() => {
    if (!OPEN_ON_LAUNCH || openedAtLaunch.current || link !== 'online') return
    openedAtLaunch.current = true
    void store.openSession(OPEN_ON_LAUNCH)
  }, [link, store])

  return (
    <View
      layout={{ flex: 1 }}
      style={{ background: t.c.glass }}
    >
      <AccessibleView layout={{ flex: 1 }} hidden={open}>
        <ChatScreen onMenu={() => setOpen(true)} />
      </AccessibleView>
      <View
        ref={scrim}
        isUserInteractionEnabled={open}
        gestureRecognizers={scrimTap}
        layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        style={{ background: 'rgba(0,0,0,0.45)', opacity: 0 }}
      />
      <AccessibleView
        ref={panel}
        modal={open}
        hidden={!open}
        gestureRecognizers={swipe}
        layout={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${DRAWER_WIDTH_FRACTION * 100}%`, maxWidth: DRAWER_MAX, paddingTop: insets.top, paddingBottom: insets.bottom }}
        style={{ background: t.c.panel, translateX: DRAWER_HIDDEN_X }}
      >
        <Drawer
          onClose={() => setOpen(false)}
          onNewSession={() => go(() => nav.push('NewSession', undefined))}
          onGoals={() => go(() => nav.push('Goals'))}
          onSettings={() => go(() => nav.push('Settings'))}
        />
      </AccessibleView>
    </View>
  )
}

const sheet = (detents: number[]) => ({ presentation: 'modal' as const, headerShown: false, sheetAllowedDetents: detents, sheetGrabberVisible: true, sheetInitialDetentIndex: 0 })

function Main() {
  const t = useTheme()
  const paired = useApp((s) => s.paired !== null)
  const reason = useApp((s) => s.linkReason)
  if (!paired) return <PairScreen reason={reason} />
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Chat">
        <Stack.Screen name="Chat" component={Shell} options={{ headerShown: false }} />
        <Stack.Screen name="More" component={MoreSheet} options={sheet([0.62, 0.95])} />
        <Stack.Screen name="Model" component={ModelSheet} options={sheet([0.7, 0.95])} />
        <Stack.Screen name="NewSession" component={NewSessionSheet} options={sheet([0.95])} />
        <Stack.Screen name="PlanReview" component={PlanReviewScreen} options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="Elicit" component={ElicitScreen} options={sheet([0.7, 0.95])} />
        <Stack.Screen name="Goals" component={GoalsScreen} options={{ title: 'Goals', headerTintColor: t.c.text }} />
        <Stack.Screen name="GoalNew" component={GoalNewScreen} options={{ title: 'New goal', headerTintColor: t.c.text }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings', headerTintColor: t.c.text }} />
        <Stack.Screen name="Git" component={GitScreen} options={{ title: 'Git', headerTintColor: t.c.text }} />
        <Stack.Screen name="Ship" component={ShipScreen} options={{ title: 'Ship', headerTintColor: t.c.text }} />
        <Stack.Screen name="Branches" component={BranchesScreen} options={{ title: 'Branches', headerTintColor: t.c.text }} />
        <Stack.Screen name="Checklist" component={ChecklistScreen} options={{ title: 'Checklist', headerTintColor: t.c.text }} />
        <Stack.Screen name="FeatureMap" component={FeatureMapScreen} options={{ title: 'Feature map', headerTintColor: t.c.text }} />
        <Stack.Screen name="FixAll" component={FixAllScreen} options={{ title: 'Fix all', headerTintColor: t.c.text }} />
        <Stack.Screen name="Tasks" component={TasksScreen} options={{ title: 'Tasks', headerTintColor: t.c.text }} />
        <Stack.Screen name="Memories" component={MemoriesScreen} options={{ title: 'Memories', headerTintColor: t.c.text }} />
        <Stack.Screen name="Trophies" component={TrophiesScreen} options={{ title: 'Trophies and rank', headerTintColor: t.c.text }} />
      </Stack.Navigator>
    </NavigationContainer>
  )
}

export function App({ onReady }: { onReady: () => void }) {
  const store = useMemo(createAppStore, [])
  useLayoutEffect(() => onReady(), [onReady])
  return (
    <StoreProvider store={store}>
      <Main />
    </StoreProvider>
  )
}
