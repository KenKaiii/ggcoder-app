import { createContext, useContext, type ReactNode } from 'react'
import { useColorScheme } from 'nitro-ui-renderer'
import { motion, palettes, playOnTint, playTints, radius, space, type, type Palette, type PlayTintName, type ThemeName } from './tokens'
import { mono } from './fonts'

export interface Theme {
  name: ThemeName
  c: Palette
  type: typeof type
  space: typeof space
  radius: typeof radius
  motion: typeof motion
  mono: typeof mono
  /** Play's captain tints for this appearance, and the ink on them. */
  play: { tint: Record<PlayTintName, string>; onTint: string }
}

function themeFor(name: ThemeName): Theme {
  return { name, c: palettes[name], type, space, radius, motion, mono, play: { tint: playTints[name], onTint: playOnTint[name] } }
}

const themes = { dark: themeFor('dark'), light: themeFor('light') }
const ThemeContext = createContext<Theme>(themes.dark)

/** Follows the system appearance unless Settings pins one. */
export function ThemeProvider({ pinned, children }: { pinned: ThemeName | null; children: ReactNode }) {
  const system = useColorScheme()
  return <ThemeContext.Provider value={themes[pinned ?? system]}>{children}</ThemeContext.Provider>
}

export function useTheme(): Theme {
  return useContext(ThemeContext)
}

export { palettes, type ThemeName, type Palette }
