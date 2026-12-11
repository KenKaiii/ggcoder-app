import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createStackNavigator, NavigationContainer } from 'nitro-ui-navigation'
import { useSafeAreaInsets, View } from 'nitro-ui-renderer'
import type { Routes } from './navigation'
import { createAppStore, pushController } from './store/boot'
import { StoreProvider, useApp, useStore } from './store/context'
import { useTheme } from './theme'
import { ChatScreen } from './screens/chat/Chat'
import { HomeScreen } from './screens/Home'
import { WindowInsetsContext } from './ui/window-insets'
import { ElicitScreen } from './screens/Elicit'
import { ModelSheet } from './screens/ModelSheet'
import { MoreSheet } from './screens/More'
import { NeedsYouSheet } from './screens/NeedsYou'
import { ChannelScreen } from './screens/play/Channel'
import { OnboardingScreen } from './screens/Onboarding'
import { PlanReviewScreen } from './screens/PlanReview'
import { DockHost, type DockNav } from './screens/AppDock'
import { pageOf } from './screens/dock-route'

const Stack = createStackNavigator<Routes>()

const sheet = (detents: number[]) => ({ presentation: 'modal' as const, headerShown: false, sheetAllowedDetents: detents, sheetGrabberVisible: true, sheetInitialDetentIndex: 0 })

function Main() {
  const paired = useApp((s) => s.paired !== null)
  const reason = useApp((s) => s.linkReason)
  const insets = useSafeAreaInsets()
  const t = useTheme()
  // A phone with no computer shows onboarding. Once paired it stays up over the app while it fades away.
  const [onboarding, setOnboarding] = useState(!paired)
  if (!paired && !onboarding) setOnboarding(true)
  const gone = useCallback(() => setOnboarding(false), [])
  return (
    <View layout={{ flex: 1 }} style={{ background: t.c.glass }}>
      {paired && (
        <WindowInsetsContext.Provider value={insets}>
          <Screens />
        </WindowInsetsContext.Provider>
      )}
      {onboarding && <OnboardingScreen reason={reason} paired={paired} onGone={gone} />}
    </View>
  )
}

/**
 * Home, with every other screen pushed or presented over it. A thread already open when the stack first
 * mounts (a demo link, a session opened at launch) starts it on Chat: a push during the stack's own first
 * mount is undone by the native stack, which leaves the chat on screen with nothing behind it.
 */
function Screens() {
  const store = useStore()
  const [initialState] = useState(() => (store.getState().currentKey ? { index: 1, routes: [{ name: 'Home' as const }, { name: 'Chat' as const }] } : undefined))
  const nav = useRef<(DockNav & { navigate(name: string, params?: object): void }) | null>(null)
  const [page, setPage] = useState(() => pageOf(initialState))
  const pageNow = useRef(page)
  pageNow.current = page
  // A tapped notification: its thread (Home shows a newly current thread as the chat), or its Play channel's page.
  useEffect(
    () =>
      pushController()?.onTap((target) => {
        const n = nav.current
        const s = store.getState()
        const current = s.currentKey ? s.sessions[s.currentKey] : undefined
        if (target.kind === 'session' && current?.sessionPath === target.open.sessionPath) {
          if (pageNow.current !== 'Chat') n?.navigate('Chat')
          return
        }
        if (pageNow.current !== 'Home') n?.dispatch({ type: 'POP_TO_TOP' })
        if (target.kind === 'channel') n?.navigate('Channel', { id: target.id })
        else store.openSession(target.open).catch(() => {})
      }),
    [store],
  )
  return (
    <DockHost page={page} nav={nav}>
    <NavigationContainer ref={nav as never} onStateChange={(s) => setPage(pageOf(s))} {...(initialState ? { initialState } : {})}>
      <Stack.Navigator initialRouteName="Home">
        <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Chat" component={ChatScreen} options={{ headerShown: false }} />
        <Stack.Screen name="More" component={MoreSheet} options={sheet([0.52, 0.7])} />
        <Stack.Screen name="Model" component={ModelSheet} options={sheet([0.7, 0.95])} />
        <Stack.Screen name="PlanReview" component={PlanReviewScreen} options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="Elicit" component={ElicitScreen} options={sheet([0.7, 0.95])} />
        <Stack.Screen name="NeedsYou" component={NeedsYouSheet} options={sheet([0.7, 0.95])} />
        <Stack.Screen name="Channel" component={ChannelScreen} options={{ headerShown: false }} />
      </Stack.Navigator>
    </NavigationContainer>
    </DockHost>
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
