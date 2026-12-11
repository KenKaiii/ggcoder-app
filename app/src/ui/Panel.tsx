import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useTheme } from '../theme'
import { Glyph } from './Glyph'
import { Screen } from './Screen'
import { Button } from './Button'
import { Txt } from './Txt'

/** The session key a panel was opened for. */
export function useSessionKey(): string {
  const route = useRoute() as { params?: { key?: string } }
  return route.params?.key ?? ''
}

export interface Loaded<T> {
  data: T | null
  error: string | null
  loading: boolean
  reload: () => void
  set: (v: T) => void
}

/** Load once on mount (and on `reload`), keeping the last good data while refreshing. */
export function useLoad<T>(load: () => Promise<T>, deps: readonly unknown[]): Loaded<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps)
  useEffect(() => {
    let alive = true
    setLoading(true)
    run()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : String(err)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [run, tick])
  return { data, error, loading, reload: () => setTick((n) => n + 1), set: setData }
}

/** A panel: scrolling rows, with its loading and error states named. */
export function Panel({ loaded, empty, children, footer }: { loaded: Pick<Loaded<unknown>, 'data' | 'error' | 'loading' | 'reload'>; empty?: string; children: ReactNode; footer?: ReactNode }) {
  const t = useTheme()
  return (
    <Screen edges={['bottom']}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ padding: t.space.gutter, gap: t.space.md }}>
          {loaded.error && (
            <View layout={{ gap: t.space.sm }}>
              <Txt variant="meta" tone="error">{loaded.error}</Txt>
              <Button label="Try again" onPress={loaded.reload} />
            </View>
          )}
          {loaded.loading && loaded.data === null && !loaded.error && (
            <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
              <Glyph status="run" />
              <Txt variant="meta" tone="textMuted">Loading…</Txt>
            </View>
          )}
          {loaded.data !== null && children}
          {loaded.data !== null && empty ? <Txt variant="meta" tone="textMuted">{empty}</Txt> : null}
        </ScrollViewContent>
      </ScrollView>
      {footer ? <View layout={{ padding: t.space.gutter, gap: t.space.sm }}>{footer}</View> : null}
    </Screen>
  )
}

/** A row in a panel: the glyph column, a title, and quiet detail. */
export function PanelRow({ status, title, detail, trailing }: { status?: Parameters<typeof Glyph>[0]['status']; title: string; detail?: string; trailing?: ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start', minHeight: 32 }}>
      {status && (
        <View layout={{ paddingTop: 3 }}>
          <Glyph status={status} />
        </View>
      )}
      <View layout={{ flex: 1, gap: 2 }}>
        <Txt variant="body" tone="text">{title}</Txt>
        {detail ? <Txt variant="caption" tone="textMuted">{detail}</Txt> : null}
      </View>
      {trailing}
    </View>
  )
}
