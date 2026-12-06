# GG Coder Mobile: design

The phone app drives the sessions running on your own computer. It uses a
drawer plus a full-screen chat and keeps the desktop Studio's look. Everything below comes from the desktop sources named in
each section; when the desktop changes, this file follows it.

## Design read

- **Surface:** mobile/native application UI (iOS first, Android next), led by a
  chat transcript.
- **Audience:** someone who already runs GG Coder on their computer and is away
  from it. They are fluent in the desktop app. They're on the move, using one
  hand, often in short glances.
- **Single job:** see what my agents are doing, and unblock them (answer, approve,
  stop, send the next message) without walking back to the computer.
- **Task and risk:** used often, a few seconds at a time. Errors cost a lot:
  Stop, Reject, Unpair and `!` commands act on a real machine. Time pressure
  rises when a session shows `?` (needs you).
- **Content:** long streamed markdown, code blocks, tool rows that fold, plan
  documents, question cards, file paths, branch names. Titles are written by
  the user and run long.
- **Platform:** a portrait phone from 320 pt wide, with a dynamic type range,
  touch only, the keyboard taking half the screen, and VoiceOver/TalkBack.
- **Constraints:** Nitro UI 0.3 primitives; the desktop Studio tokens; Cascadia
  Code (SIL OFL) bundled as `.ttf`; no hover anywhere.
- **Governing laws (ux-laws.md):**
  - *Fitts:* Send/Stop, the drawer button and every row are at least 44 pt and
    sit in the thumb zone. Destructive actions never sit next to the safe one
    at the same weight.
  - *Zeigarnik:* a session that needs you keeps its coral `?` until it's
    answered, in the drawer and in the chat title, so unfinished work stays
    visible.

## Evidence

- **Local (leads):** the desktop Studio sources. The palette is
  `gg-app/src/App.css:422-510`, the marks come from `StatusGlyph.tsx`, the heat
  from `ascii-heat.ts` and `Studio.css` (`ink-cool`), the splash from
  `BootSplash.tsx` plus `vendor/ascii-rest/dissolve.ts`, the composer from
  `Composer.tsx`, and the transcript from `TranscriptRow.tsx`.
- **Structure:** a drawer with the machine name and recents, a pill title with
  the session and project, a `⋯` menu, right-aligned user bubbles, unboxed
  assistant text, and a floating composer.
- **Contrast:** `research/sheets/t3code.jpg` and `claude.jpg`. They have
  heavier chrome and more colour. We deliberately take neither.

## Thesis

**One quiet grey room where only fresh work is warm.** Surfaces are tinted greys:
the screen is the glass, and grouped things sit on a panel one step lighter.
Edges are visible but quiet: the `border` token (about 20% ink) outlines the
prompt box, the model chip, the New session row and the selected session. The
`hairline` token stays faint for dividers only. The brightest ink is kept for what is going on right
now. Coral (`heat`) is the one hue, and it appears in exactly three places:

1. **New text:** each streamed word lands coral and cools to text in 900 ms.
2. **A session that needs you:** its `?` mark stays coral until answered.
3. **Send:** the key goes coral only when there's something to send. Stop and
   an empty composer stay grey.

The memorable device is the desktop's own: **GG condensing out of coral dust**
on launch, and the same heat running through every streamed word, so the phone
feels like a live window onto the machine.

### Anti-default check

- *Drawer plus chat* belongs because it is the platform-standard way to put
  many sessions one swipe from the conversation. That is the job.
- *Pill title* belongs because it carries the two facts that change between
  sessions, the session and the project, without a toolbar.
- *Floating composer* belongs because it keeps Send in the thumb zone above
  the keyboard inset. It has a `field` fill and a `border` outline.
- *No cards in cards:* panels are flat rows on one surface.
- *No tint-on-tint badges:* status is a glyph in a monospace column, never a
  chip.
- *No emoji* anywhere. Marks are Cascadia glyphs or pixel shapes drawn
  natively.

## Structural fingerprint

| Screen | Skeleton |
|---|---|
| Drawer | header (machine, link mark) · action row · grouped list (projects › sessions) · footer actions |
| Chat | pill title bar · bottom-anchored list · floating composer |
| Panels (Git, Checklist…) | title bar · single column of hairline rows · closing actions |
| Sheets (Model, New session) | grabber · titled choice groups · one primary |
| Pair | centred camera window · one alternate action |
| Splash | centred ASCII only |

## Tokens (`app/src/theme/tokens.ts`)

These are copied from the Studio palette. The theme follows the system
appearance unless Settings pins it.

| Role | Dark | Light | Desktop token |
|---|---|---|---|
| glass (screen) | `#16171c` | `#e9ecef` | `--glass` |
| panel (grouped surface) | `#27282b` | `#f3f5f6` | `--panel-solid` |
| field (composer, inputs) | `#1f2023` | `#eceef1` | `--field-solid` |
| raised (sheets, menus) | `#2a2b2f` | `#f8f9fa` | `--surface-2` |
| wash (pressed, user bubble) | `rgba(223,229,235,.08)` | `rgba(10,20,40,.06)` | `--user-bg` |
| wash strong (selected) | `rgba(223,229,235,.10)` | `rgba(10,20,40,.09)` | `--wash-strong` |
| hairline | `rgba(223,229,235,.08)` | `rgba(10,20,40,.10)` | `--hairline` |
| code background | `rgba(0,0,0,.22)` | `rgba(10,20,40,.05)` | `--code-bg` |
| text | `#dfe5eb` | `#14171b` | `--text` |
| text secondary | `#bcc3cc` | `#333a42` | `--text-secondary` |
| text muted | `#9da5af` | `#4f5761` | `--text-muted` |
| text dim | `#8e96a1` | `#565e68`* | `--text-dim` |
| bright (now, primary fill) | `#fbfcfd` | `#07090b` | `--bright` |
| on bright | `#14161a` | `#f6f7f9` | `--on-bright` |
| heat | `#ff7a59` | `#b23a1c` | `--heat` |
| on heat | `#14161a` | `#ffffff` | `--on-heat` |
| error | `#ff7d70` | `#b8241a` | `--error` |
| success | `#7fdc95` | `#1a6c33` | `--success` |

\* The desktop's light `#59616b` measures 4.42:1 on a selected row, so the
phone uses a step darker. Every text/fill pair is checked by
`src/theme/tokens.test.ts`. The light heat is the
desktop's darker coral, chosen so it holds 4.5:1 on paper.

**Type:**
- The system sans (SF Pro / Roboto) for all UI text, and Cascadia Code for
  marks, code, paths and ASCII.
- Sizes: caption 12, meta 13, body 15, read 16, title 17, large 22. All scale
  with Dynamic Type.
- Line height is 1.45 for reading and 1.3 for controls.

**Spacing:** the desktop's 2 pt step: 4, 8, 12, 16, 20, 24. The screen gutter
is 16 and the row height is at least 44.

**Radius:** bubble 18, composer 22, panel 14, control 10, pill 999.

**Motion:**
- Ease out (`0.22, 1, 0.36, 1`): fast 150 ms, medium 260 ms, heat cool 900 ms.
- Reduce Motion turns off the splash animation, word heat and the working breath.
  The ring becomes a static mark, and heat becomes an instant colour.
- Working state: a 2px bar sweeps across the chat top (a session-progress indicator),
  and the working ring and status text breathe between full and 45% ink
  (600ms steps). The drawer slides in 200ms with an ease-out curve.

## Glyphs (from `StatusGlyph.tsx`)

There is one Cascadia column, 16 pt wide, in front of every session and every
tool row.

| State | Mark | Ink | Spoken |
|---|---|---|---|
| run | ring of 11 dashes, warm head, breathing | text, head heat | "Working" |
| ask | `?` | heat | "Needs you" |
| bad | pixel `×` | text dim | "Failed" |
| stop | pixel `×` | text dim | "Stopped" |
| ok | pixel `✓` | text secondary | "Done" |
| idle | empty | n/a | "Idle" |

Projects carry their critter mark (`CritterMark.tsx`): a 5×5 pixel creature
seeded by the project path.

## Heat (from `ascii-heat.ts` and `Studio.css`)

- **Streamed words:** a word appended to the live reply starts at heat and
  cools to `text` over 900 ms. Each word cools on its own, so the reply reads
  as a warm leading edge.
- **ASCII (splash):** a cell whose shade ramp `" .·░▒▓█"` gets denser goes hot
  (heat), then warm (55% heat), then plain, over 0.7 s.

## Components and states

- **Session row:** glyph column · title (one line, ellipsis) · project dim. When
  pressed it takes the wash. When selected it takes the wash strong. A long
  press offers Rename and Move to trash (destructive, with confirmation).
- **User bubble:** wash fill, radius 18, right-aligned, max 85% wide, text ink
  paired.
- **Assistant reply:** no box. GGText markdown at read size, code blocks on the
  code background with horizontal scroll and selectable text.
- **Tool row:** glyph column · one-line summary in text dim (`tool-format.ts`).
  Tapping it expands to show the args and the result in Cascadia.
- **Thinking:** a dim "Thinking" that breathes. The text folds behind it.
- **Time marker:** a centred caption in text dim.
- **Notice (error, compaction):** a row with the glyph column. An error is in
  the error colour with its one next action.
- **Composer:**
  - It's the field fill with radius 22.
  - Row 1 is attachments.
  - Row 2 is the text, up to 6 lines.
  - Row 3 is `+` · the model chip · spacer · Send/Stop.
  - Send is coral when enabled, Stop is grey, and an empty composer has a
    disabled grey Send.
- **Queue strip:** dim text above the composer, "2 queued", which expands to a
  list with Cancel.
- **Ask card:**
  - It sits on the panel surface and shows the question, then the options as
    44 pt rows, then an Other field.
  - Its primary is "Answer" in bright.
  - Skip is a text button on the opposite side.
- **Plan review:**
  - A full-screen sheet with the plan markdown.
  - At the bottom: Accept (bright), Revise (plain), Reject (text, error ink,
    confirmation).
- **Empty, loading, error:** each names its cause and one next action. For
  example: "Your computer is offline. GG Coder reconnects when it's back."
  with Retry.

## Accessibility

- Every interactive view carries a label, a role and a state through the
  `GGText`/`GGAccessible` wrapper. Glyphs speak their state word.
- Touch targets are at least 44×44 pt, and the visual can be smaller inside a
  larger hit area.
- Text scales with Dynamic Type up to AX3 without clipping. Rows grow in
  height.
- Contrast is at least 4.5:1 for text and at least 3:1 for marks and control
  boundaries, measured against the tokens.
- Reduce Motion is honoured everywhere (see Motion).
- Streaming text is announced politely, once per finished paragraph, not per
  word.

## Production checks owed

These are recorded in the final report as pass, fail or unverified:

- contrast scan
- the slop gate
- VoiceOver walk of Pair → Drawer → Chat → Ask
- Dynamic Type at AX3
- Reduce Motion
- offline and reconnect
- a daemon restart mid-stream
