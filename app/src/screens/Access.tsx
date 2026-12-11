import { View } from 'nitro-ui-renderer'
import { AccessibleView } from 'app-ggtext'
import type { PermissionState } from '../platform'
import { useTheme } from '../theme'
import { Glyph } from '../ui/Glyph'
import { Icon } from '../ui/Icon'
import { useSwap } from '../ui/Motion'
import { Txt } from '../ui/Txt'
import { cameraLine } from './onboarding-flow'

/**
 * Onboarding's access step: every permission the app asks the system for, which is the camera alone.
 * Its row says where access stands and changes with a fade when that does.
 */
export function AccessContent({ camera }: { camera: PermissionState }) {
  const t = useTheme()
  const { shown, ref } = useSwap(camera)
  const line = cameraLine(shown)
  return (
    <View layout={{ alignItems: 'center', gap: t.space.md, width: '100%', maxWidth: 264 }}>
      <AccessibleView isElement role="header" label="Allow access">
        <Txt variant="large" tone="bright">Allow access</Txt>
      </AccessibleView>
      <AccessibleView isElement label={`Camera. ${line}`} layout={{ alignSelf: 'stretch' }}>
        <View layout={{ padding: t.space.md }} style={{ background: t.c.panel, cornerRadius: t.radius.panel }}>
          <View ref={ref} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md }}>
            <Icon name="camera" size={22} tone="text" />
            <View layout={{ flex: 1, gap: 2 }}>
              <Txt variant="body" tone="bright" fontWeight="medium">Camera</Txt>
              <Txt variant="meta" tone="textMuted">{line}</Txt>
            </View>
            {shown === 'granted' ? <Icon name="check" size={18} tone="success" /> : shown === 'undetermined' ? null : <Glyph status="bad" />}
          </View>
        </View>
      </AccessibleView>
      <Txt variant="caption" tone="textMuted" textAlign="center">That’s the only one. Photos and files you attach go through the system’s picker.</Txt>
    </View>
  )
}
