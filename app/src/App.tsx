import { useLayoutEffect, useMemo, useState } from 'react'
import { createStackNavigator, NavigationContainer } from 'nitro-ui-navigation'
import { useSafeAreaInsets } from 'nitro-ui-renderer'
import type { Routes } from './navigation'
import { createAppStore } from './store/boot'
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
import { NewChannelScreen } from './screens/play/NewChannel'
import { PairScreen } from './screens/Pair'
import { PlanReviewScreen } from './screens/PlanReview'
import { SettingsScreen } from './screens/Settings'

const Stack = createStackNavigator<Routes>()

const sheet = (detents: number[]) => ({ presentation: 'modal' as const, headerShown: false, sheetAllowedDetents: detents, sheetGrabberVisible: true, sheetInitialDetentIndex: 0 })

function Main() {
  const paired = useApp((s) => s.paired !== null)
  const reason = useApp((s) => s.linkReason)
  const insets = useSafeAreaInsets()
  if (!paired) return <PairScreen reason={reason} />
  return (
    <WindowInsetsContext.Provider value={insets}>
      <Screens />
    </WindowInsetsContext.Provider>
  )
}

/**
 * Home, with every other screen pushed or presented over it. A thread already open when the stack first
 * mounts (a demo link, a session opened at launch) starts it on Chat: a push during the stack's own first
 * mount is undone by the native stack, which leaves the chat on screen with nothing behind it.
 */
function Screens() {
  const t = useTheme()
  const store = useStore()
  const [initialState] = useState(() => (store.getState().currentKey ? { index: 1, routes: [{ name: 'Home' as const }, { name: 'Chat' as const }] } : undefined))
  return (
    <NavigationContainer {...(initialState ? { initialState } : {})}>
      <Stack.Navigator initialRouteName="Home">
        <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Chat" component={ChatScreen} options={{ headerShown: false }} />
        <Stack.Screen name="More" component={MoreSheet} options={sheet([0.62, 0.95])} />
        <Stack.Screen name="Model" component={ModelSheet} options={sheet([0.7, 0.95])} />
        <Stack.Screen name="PlanReview" component={PlanReviewScreen} options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="Elicit" component={ElicitScreen} options={sheet([0.7, 0.95])} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings', headerTintColor: t.c.text }} />
        <Stack.Screen name="NeedsYou" component={NeedsYouSheet} options={sheet([0.7, 0.95])} />
        <Stack.Screen name="NewChannel" component={NewChannelScreen} options={{ title: 'New channel', headerTintColor: t.c.text }} />
        <Stack.Screen name="Channel" component={ChannelScreen} options={{ title: 'Channel', headerTintColor: t.c.text }} />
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
