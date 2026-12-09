// Model names and thinking levels as the desktop shows them
// (gg-app/src/model-name.ts, thinking-display.tsx); change both together.

export interface NamedModel {
  id: string
  name: string
}

/** A model id as its registry name ("Gemini 3.5 Flash"); the id until the list arrives, "…" with no id. */
export function modelDisplayName(models: readonly NamedModel[] | null | undefined, id: string | undefined | null): string {
  if (!id) return '…'
  return models?.find((m) => m.id === id)?.name ?? id
}

// The provider's logo already says whose model it is, so a brand leading a family
// name is dropped. Only before a word: "Grok 4.7" keeps its brand.
const BRAND_LEAD = /^(Claude)\s+(?=[A-Za-z]{3,})/

/** The name as shown beside its provider's logo: "Opus 5.5" for "Claude Opus 5.5". */
export function shortModelName(name: string): string {
  return name.replace(BRAND_LEAD, '')
}

/** The brand `shortModelName` dropped, for screen readers ("Claude"), or "". */
export function droppedBrand(name: string): string {
  return BRAND_LEAD.exec(name)?.[1] ?? ''
}

export function modelShortName(models: readonly NamedModel[] | null | undefined, id: string | undefined | null): string {
  return shortModelName(modelDisplayName(models, id))
}

const LABELS: Readonly<Record<string, string>> = {
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'X-High',
  max: 'Max',
}

/** "High", "X-High"; "Off" for no level. */
export function thinkingLabel(level: string | null | undefined): string {
  if (!level) return 'Off'
  return LABELS[level] ?? level.charAt(0).toUpperCase() + level.slice(1)
}
