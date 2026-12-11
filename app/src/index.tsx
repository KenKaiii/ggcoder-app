import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { Appearance, Application, renderRoot, ViewController, View, Window } from 'nitro-ui-renderer'
import { App } from './App'
import { Splash } from './screens/Splash'
import { usePrefs } from './store/prefs'
import { markLaunched } from './ui/launched'
import { ThemeProvider } from './theme'

function Root({ window }: { window: Window }) {
  const prefs = usePrefs()
  const [splash, setSplash] = useState(true)
  const [appReady, setAppReady] = useState(false)
  // The native launch screen is the bare backdrop; React's splash forms the face on it.
  useLayoutEffect(() => window.hideSplashScreen(), [window])
  // UIKit's own pieces (text fields, sheets, the keyboard) follow the chosen theme too.
  useEffect(() => Appearance.setColorScheme(prefs.theme === 'system' ? 'auto' : prefs.theme), [prefs.theme])
  const done = useCallback(() => (setSplash(false), markLaunched()), [])
  const ready = useCallback(() => setAppReady(true), [])
  return (
    <ThemeProvider pinned={prefs.theme === 'system' ? null : prefs.theme}>
      <View layout={{ flex: 1 }}>
        <App onReady={ready} />
        {splash && <Splash ready={appReady} onDone={done} />}
      </View>
    </ThemeProvider>
  )
}

Application.registerRoot((scene) => {
  const controller = new ViewController()
  const window = new Window(scene, controller)
  window.showSplashScreen('launch_screen')
  renderRoot(<Root window={window} />, controller)
  return window
})
