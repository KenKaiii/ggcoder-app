import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View, useKeyboardInset, type TextInputRef } from 'nitro-ui-renderer'
import { AccessibleView, FrostView, KeyboardDockView } from 'app-ggtext'
import { useNav } from '../navigation'
import { useTheme } from '../theme'
import { placeholderInk } from '../screens/chat/Composer'
import { AsciiTitle } from './AsciiTitle'
import { Button, Glass, IconButton, ROUND_KEY } from './Button'
import { FROST_REACH } from './FloatingHead'
import { DotFace } from './DotFace'
import { Icon } from './Icon'
import { Float } from './Motion'
import { LEAD_CRITTER } from '../store/play'
import type { IconName } from './icons'
import { Tap } from './Tap'
import { Txt } from './Txt'
import { useWindowInsets } from './window-insets'
import { useSpringLayout } from './spring'
import { useHideDock } from '../screens/AppDock'

/** Every dock key: a 44pt circle, its whole face the hit. */
export const KEY = ROUND_KEY
/** The dock's glass around its keys. */
export const DOCK_PAD = 4
export const DOCK = KEY + 2 * DOCK_PAD

/** Whether this screen is the one on top, so what moves on it pauses underneath another. */
export function useOnTop(): boolean {
  const nav = useNav()
  const [onTop, setOnTop] = useState(true)
  useEffect(() => {
    const focus = nav.addListener('focus', () => setOnTop(true))
    const blur = nav.addListener('blur', () => setOnTop(false))
    return () => (focus(), blur())
  }, [nav])
  return onTop
}

/**
 * A top-level page (Home, New channel, …): its ASCII title at the same spot on every page, its content
 * scrolling under a frosted status bar, over the app's dock. `field` (Home's search) takes the dock's
 * place and rides the keyboard; `pill` floats above it.
 */
export function Page({ title, titleKeys, field, pill, children, onTapOutside, shown = true }: { title: string; titleKeys?: ReactNode; field?: ReactNode; pill?: ReactNode; children: ReactNode; onTapOutside?: () => void; shown?: boolean }) {
  const t = useTheme()
  const insets = useWindowInsets()
  const keyboard = useKeyboardInset()
  const onTop = useOnTop()
  // The app's dock (DockHost) lies under this; a field takes its place while it's up.
  useHideDock(!!field && shown)
  // Each time the page comes into view its title forms again.
  const [arrivals, setArrivals] = useState(0)
  const wasShown = useRef(shown)
  useEffect(() => {
    if (shown && !wasShown.current) setArrivals((n) => n + 1)
    wasShown.current = shown
  }, [shown])
  const bottom = Math.max(insets.bottom, t.space.sm)
  return (
    <View layout={{ flex: 1 }} style={{ background: t.c.panel }}>
      <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
        <ScrollViewContent layout={{ paddingTop: insets.top + t.space.md, paddingBottom: Math.max(keyboard, bottom) + t.space.xs + DOCK + t.space.lg + (pill ? ACTION_PILL + t.space.sm : 0) }}>
          <TitleRow key={arrivals} title={title} keys={titleKeys} active={onTop && shown} />
          {children}
        </ScrollViewContent>
      </ScrollView>
      <FrostView edge="top" tint={t.c.panel} layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + FROST_REACH }} />
      <KeyboardDockView gap={t.space.sm} {...(onTapOutside ? { onTapOutside } : {})} layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: t.space.xs, paddingBottom: bottom }}>
        {field && <FrostView edge="bottom" tint={t.c.panel} layout={{ position: 'absolute', left: 0, right: 0, top: -FROST_REACH, bottom: 0 }} />}
        {pill}
        {field ?? <View layout={{ height: DOCK }} isUserInteractionEnabled={false} />}
      </KeyboardDockView>
    </View>
  )
}

/** The title, and a page's own keys (Home's search) at its right: the same spot on every page and sheet. */
function TitleRow({ title, keys, active }: { title: string; keys?: ReactNode; active: boolean }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.gutter, paddingBottom: t.space.md }}>
      <View layout={{ flex: 1 }}>
        <AsciiTitle word={title} active={active} />
      </View>
      {keys}
    </View>
  )
}

/**
 * A sheet or modal over the chat (Session, Model, the plan, …), dressed as a page: its ASCII title,
 * its content scrolling, and `footer` (its keys) kept above the keyboard.
 */
export function Sheet({ title, titleKeys, footer, children }: { title: string; titleKeys?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  const t = useTheme()
  const insets = useWindowInsets()
  const keyboard = useKeyboardInset()
  const onTop = useOnTop()
  const bottom = Math.max(keyboard, insets.bottom, t.space.md)
  return (
    <View layout={{ flex: 1 }} style={{ background: t.c.panel }}>
      <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
        <ScrollViewContent layout={{ paddingTop: t.space.xl, paddingBottom: footer ? t.space.lg : bottom + t.space.lg }}>
          <TitleRow title={title} keys={titleKeys} active={onTop} />
          {children}
        </ScrollViewContent>
      </ScrollView>
      {footer && <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.sm, paddingBottom: bottom, gap: t.space.sm }}>{footer}</View>}
    </View>
  )
}

/** A row on glass that opens or does one thing: an icon on its own circle, a label, a detail line, a chevron when it goes somewhere. */
export function GlassRow({ icon, label, detail, hint, onPress, chevron = true, danger, disabled }: { icon: IconName; label: string; detail?: string; hint?: string; onPress: () => void; chevron?: boolean; danger?: boolean; disabled?: boolean }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} label={detail ? `${label}, ${detail}` : label} {...(hint ? { hint } : {})} {...(disabled ? { disabled } : {})} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, height: ROW, paddingLeft: (ROW - LIT) / 2, paddingRight: t.space.lg, overflow: 'hidden' }} style={{ cornerRadius: ROW / 2 }}>
      <Glass />
      <View layout={{ width: LIT, height: LIT, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} style={{ cornerRadius: LIT / 2 }}>
        <Glass />
        <Icon name={icon} size={18} color={danger ? t.c.error : disabled ? t.c.textMuted : t.c.bright} />
      </View>
      <View layout={{ flex: 1, gap: 2 }}>
        <Txt variant="read" fontWeight="semibold" color={danger ? t.c.error : disabled ? t.c.textMuted : t.c.bright} numberOfLines={1}>{label}</Txt>
        {detail ? <Txt variant="meta" tone="textMuted" numberOfLines={1}>{detail}</Txt> : null}
      </View>
      {chevron && <Icon name="chevronRight" size={16} tone="textMuted" />}
    </Tap>
  )
}
const ROW = 60

/** One choice of a few (Thinking, a form's options): on glass when picked, a hairline ring when not. */
export function GlassChip({ label, on, onPress, disabled }: { label: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} label={label} selected={on} haptic="selection" {...(disabled ? { disabled } : {})} layout={{ height: CHIP, paddingHorizontal: t.space.md, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', ...(on ? {} : { borderWidth: 1 }) }} style={{ cornerRadius: CHIP / 2, borderColor: t.c.hairline }}>
      {on && <Glass />}
      <Txt variant="body" tone={on ? 'bright' : disabled ? 'textMuted' : 'textSecondary'} fontWeight={on ? 'semibold' : 'regular'}>{label}</Txt>
    </Tap>
  )
}
const CHIP = 36

/** A dock of keys: one glass capsule, centred. */
export function DockKeys({ children }: { children: ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ alignItems: 'center' }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xl, padding: DOCK_PAD, paddingHorizontal: t.space.sm }} style={{ cornerRadius: DOCK / 2 }}>
        <Glass />
        {children}
      </View>
    </View>
  )
}

/** Inside the dock key, the lit circle that marks the page you're on. */
const LIT = 36

/** A key in the dock: its icon on the dock's glass; the page you're on sits on its own circle of glass, its icon bright, the others' quieter. `children` lie over it (a status dot). */
export function DockKey({ icon, size = 20, label, onPress, disabled, selected = false, children }: { icon: IconName; size?: number; label: string; onPress: () => void; disabled?: boolean; selected?: boolean; children?: ReactNode }) {
  const t = useTheme()
  return (
    <Tap
      onPress={onPress}
      label={label}
      {...(disabled ? { disabled } : {})}
      selected={selected}
      layout={{ width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center' }}
      style={{ cornerRadius: KEY / 2 }}
    >
      <View layout={{ width: LIT, height: LIT, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} style={{ cornerRadius: LIT / 2 }}>
        {selected && <Glass />}
        <Icon name={icon} size={size} color={selected ? t.c.bright : disabled ? t.c.textMuted : t.c.textSecondary} />
      </View>
      {children}
    </Tap>
  )
}

/** The action pill's height: a tap target, a little taller than the link pill. */
export const ACTION_PILL = 44

/**
 * A page's one action, floating above the dock as the link pill does: a critter and a few words on glass.
 * It rises in once `show` and sinks away when not.
 */
export function ActionPill({ label, onPress, show, busy }: { label: string; onPress: () => void; show: boolean; busy?: boolean }) {
  const t = useTheme()
  const [shown, setShown] = useState(show)
  useEffect(() => {
    if (show) setShown(true)
  }, [show])
  if (!shown) return null
  return (
    // In the bar's flow, not floated past its top: a view outside its parent's bounds never gets the tap.
    // Hidden, it folds to nothing from the bottom up, so it fades where it stood.
    <View layout={{ alignSelf: 'center', maxWidth: '100%', height: show ? ACTION_PILL : 0, justifyContent: 'flex-end', marginBottom: t.space.sm + t.space.xs, paddingHorizontal: t.space.gutter }} isUserInteractionEnabled={show && !busy}>
      <Float leaving={!show} layout={{ maxWidth: '100%' }}>
        <Tap onPress={onPress} label={busy ? `${label}, working` : label} disabled={!!busy} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, height: ACTION_PILL, paddingLeft: t.space.sm + 2, paddingRight: t.space.lg, overflow: 'hidden' }} style={{ cornerRadius: ACTION_PILL / 2 }}>
          <Glass />
          <DotFace critter={LEAD_CRITTER} size={24} mood={busy ? 'working' : 'idle'} live seed="action" />
          <Txt variant="read" tone="bright" fontWeight="semibold" numberOfLines={1} layout={{ flexShrink: 1 }}>{busy ? `${label}…` : label}</Txt>
        </Tap>
      </Float>
    </View>
  )
}

/** A dock row across the screen: Home's search field and its close key. */
export function DockRow({ children }: { children: ReactNode }) {
  const t = useTheme()
  return <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.gutter, height: DOCK }}>{children}</View>
}

/** A one-line field on glass, a capsule: an icon or a prefix, its own placeholder, and a clear key once typed in. */
export function GlassField({ icon, prefix, placeholder, onChange, inputRef }: { icon?: IconName; prefix?: string; placeholder: string; onChange: (text: string) => void; inputRef?: RefObject<TextInputRef | null> }) {
  const t = useTheme()
  const own = useRef<TextInputRef>(null)
  const field = inputRef ?? own
  const [text, setText] = useState('')
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', height: KEY, paddingLeft: t.space.lg, gap: t.space.sm, overflow: 'hidden' }} style={{ cornerRadius: KEY / 2 }}>
      <Glass />
      {icon && <Icon name={icon} size={16} tone="textMuted" />}
      {prefix && <Txt variant="read" tone="textMuted">{prefix}</Txt>}
      <View layout={{ flex: 1, justifyContent: 'center' }}>
        {text === '' && (
          <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center' }} isUserInteractionEnabled={false}>
            <Txt variant="read" color={placeholderInk(t.c.text, t.c.field)} numberOfLines={1}>{placeholder}</Txt>
          </View>
        )}
        <TextInput ref={field} onTextChanged={(c) => (setText(c.text), onChange(c.text))} layout={{ minHeight: KEY }} />
      </View>
      {text !== '' ? (
        <IconButton icon="close" label="Clear" tone="textMuted" onPress={() => (field.current?.setText(''), setText(''), onChange(''))} />
      ) : (
        <View layout={{ width: t.space.md }} />
      )}
    </View>
  )
}

/** A group's caption on a page, lined up with the title. */
export function PageLabel({ children, count, icon }: { children: string; count?: number; icon?: ReactNode }) {
  const t = useTheme()
  return (
    <AccessibleView isElement role="header" label={count ? `${children}, ${count} picked` : children} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.gutter, paddingTop: t.space.lg, paddingBottom: t.space.sm, minHeight: 20 }}>
      {icon}
      <Txt variant="caption" tone="textMuted" fontWeight="semibold">{children.toUpperCase()}</Txt>
      {count ? (
        <View layout={{ minWidth: 22, height: 22, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} style={{ cornerRadius: 11 }}>
          <Glass />
          <Txt variant="caption" tone="bright" fontWeight="semibold" lineHeight={14}>{String(count)}</Txt>
        </View>
      ) : null}
    </AccessibleView>
  )
}

/** A glass switch between a few choices (the Theme, the Space's tabs): the chosen one on its own glass. */
export function GlassSegmented<T extends string>({ label, value, options, onChange, tabs = false }: { label: string; value: T; options: readonly { id: T; label: string; count?: number }[]; onChange: (v: T) => void; /** It switches what the page shows: spoken as tabs. */ tabs?: boolean }) {
  return (
    <View layout={{ flexDirection: 'row', padding: 4, gap: 4, overflow: 'hidden' }} style={{ cornerRadius: (KEY + 8) / 2 }}>
      <Glass />
      {options.map((o) => {
        const on = value === o.id
        return (
          <Tap key={o.id} onPress={() => onChange(o.id)} label={`${label}: ${o.label}${o.count !== undefined ? `, ${o.count}` : ''}`} role={tabs ? 'tab' : 'button'} selected={on} haptic="selection" layout={{ flex: 1, flexDirection: 'row', gap: 6, height: KEY, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} style={{ cornerRadius: KEY / 2 }}>
            {on && <Glass />}
            <Txt variant="body" tone={on ? 'bright' : 'textSecondary'} fontWeight={on ? 'semibold' : 'regular'}>{o.label}</Txt>
            {o.count !== undefined && o.count > 0 && <Txt variant="meta" tone="textMuted">{String(o.count)}</Txt>}
          </Tap>
        )
      })}
    </View>
  )
}

/** A sheet's key: the app's Button at sheet size (small: chat size). `plain` for the other choice of a pair, `danger` in error ink. */
export function GlassKey({ label, onPress, danger, plain, busy, disabled, flex, small }: { label: string; onPress: () => void; danger?: boolean; plain?: boolean; busy?: boolean; disabled?: boolean; flex?: boolean; small?: boolean }) {
  return (
    <Button
      label={label}
      onPress={onPress}
      kind={danger ? 'danger' : plain ? 'plain' : 'primary'}
      size={small ? 'sm' : 'md'}
      haptic={danger ? 'warning' : 'light'}
      {...(busy ? { busy } : {})}
      {...(disabled ? { disabled } : {})}
      {...(flex ? { layout: { flex: 1 } } : {})}
    />
  )
}

/** The switch's track and knob. */
const SWITCH_W = 50
const SWITCH_H = 30
const KNOB = 24

/** An on/off switch in the app's inks: bright when on, a ringed wash when off. Drawn only; its row takes the tap. */
function GlassSwitch({ on }: { on: boolean }) {
  const t = useTheme()
  const inset = (SWITCH_H - KNOB) / 2
  return (
    <View
      layout={{ width: SWITCH_W, height: SWITCH_H, borderWidth: 1, justifyContent: 'center', paddingHorizontal: inset - 1, alignItems: on ? 'flex-end' : 'flex-start' }}
      style={{ cornerRadius: SWITCH_H / 2, background: on ? t.c.bright : t.c.washStrong, borderColor: on ? t.c.bright : t.c.border }}
    >
      <View layout={{ width: KNOB, height: KNOB }} style={{ cornerRadius: KNOB / 2, background: on ? t.c.onBright : t.c.textMuted }} />
    </View>
  )
}

/** A setting that's on or off: its label and what it does, a switch at the right, the whole row the tap. The switch springs across. */
export function GlassSwitchRow({ label, detail, on, onChange, disabled }: { label: string; detail?: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  const t = useTheme()
  const spring = useSpringLayout()
  return (
    <View ref={spring.ref}>
      <Tap
        onPress={() => spring.run(() => onChange(!on))}
        label={`${label}, ${on ? 'on' : 'off'}${detail ? `. ${detail}` : ''}`}
        hint={on ? 'Turns it off' : 'Turns it on'}
        selected={on}
        haptic="selection"
        {...(disabled ? { disabled } : {})}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, minHeight: ROW, paddingVertical: t.space.sm, paddingLeft: t.space.lg, paddingRight: (ROW - SWITCH_H) / 2, overflow: 'hidden' }}
        style={{ cornerRadius: ROW / 2 }}
      >
        <Glass />
        <View layout={{ flex: 1, gap: 2 }}>
          <Txt variant="read" fontWeight="semibold" color={disabled ? t.c.textMuted : t.c.bright} numberOfLines={1}>{label}</Txt>
          {detail ? <Txt variant="meta" tone="textMuted" numberOfLines={2}>{detail}</Txt> : null}
        </View>
        <GlassSwitch on={on} />
      </Tap>
    </View>
  )
}

/** A fact in a settings list (the version): its icon and label as a GlassRow's, and its value at the right. */
export function GlassValueRow({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const t = useTheme()
  return (
    <AccessibleView isElement label={`${label}, ${value}`} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.md, height: ROW, paddingLeft: (ROW - LIT) / 2, paddingRight: t.space.lg, overflow: 'hidden' }} style={{ cornerRadius: ROW / 2 }}>
      <Glass />
      <View layout={{ width: LIT, height: LIT, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} style={{ cornerRadius: LIT / 2 }}>
        <Glass />
        <Icon name={icon} size={18} tone="bright" />
      </View>
      <Txt variant="read" tone="bright" fontWeight="semibold" numberOfLines={1} layout={{ flex: 1 }}>{label}</Txt>
      <Txt variant="body" tone="textMuted" numberOfLines={1}>{value}</Txt>
    </AccessibleView>
  )
}
