# GG Coder Mobile: design

The phone app is Play on the go: the channels running on your own computer,
each channel's captain and the coders it sends work to. It uses a drawer of
channels plus a full-screen chat and keeps the desktop Studio's look, with
Play's room on top (`gg-app/src/Play.css`). Everything below comes from the desktop sources named in
each section; when the desktop changes, this file follows it.

## Design read

- **Surface:** mobile/native application UI (iOS first, Android next), led by a
  chat transcript.
- **Audience:** someone who already runs GG Coder on their computer and is away
  from it. They are fluent in the desktop app. They're on the move, using one
  hand, often in short glances.
- **Single job:** see what my captains and their coders are doing, and unblock
  them (answer, approve, stop, send the captain the next job) without walking
  back to the computer.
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
- **Structure:** a drawer with the machine name and the channels (each
  captain, then its live coders, as `PlaySidebar.tsx` lists them), a pill
  title with the captain's face and `#channel` (or the coder's project), a `⋯`
  menu, right-aligned user bubbles in the captain's tint, the captain's
  replies under its face and name (`TranscriptRow.tsx` PlayAgentRow), and a
  floating composer.
- **Contrast:** `research/sheets/t3code.jpg` and `claude.jpg`. They have
  heavier chrome and more colour. We deliberately take neither.

## Thesis

**One quiet grey room where only fresh work is warm, and each captain keeps its own colour.** Surfaces are tinted greys:
the screen is the glass, and grouped things sit on a panel one step lighter.
Edges are visible but quiet: the `border` token (about 20% ink) outlines the
prompt box, the model chip, the New session row and the selected session. The
`hairline` token stays faint for dividers only. The brightest ink is kept for what is going on right
now. Coral (`heat`) is the first hue, and it appears in exactly three places:

1. **New text:** each streamed word lands coral and cools to text in 900 ms.
2. **Something that needs you:** its `?` mark and its unread count stay coral
   until answered.
3. **Send:** the key goes coral only when there's something to send. Stop and
   an empty composer stay grey.

Play's captain tints are the second hue, as on the desktop. Each captain keeps
one tint (`playTints`): its face's dots, its name, and your bubbles in its
thread. A coder wears a tint fixed by its project's folder, and your bubbles
in a coder's thread are grey. Nothing else takes a tint.

The memorable device is the desktop's own: **GG condensing out of coral dust**
on launch, and the same heat running through every streamed word, so the phone
feels like a live window onto the machine.

### Anti-default check

- *Drawer plus chat* belongs because it is the platform-standard way to put
  every channel one swipe from the conversation. That is the job.
- *Pill title* belongs because it carries the two facts that change between
  threads, who you're talking to and where, without a toolbar.
- *Dot faces* belong because they are Play's own device: each captain is a
  Dot matrix critter (`dot-critter.ts`), so a glance at the drawer says who
  is who.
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
| Drawer | header (machine, link mark) · Needs you row · grouped list (#channel › captain, coders) · footer actions (New channel, Settings) |
| Chat | pill title bar (face, #channel or project) · bottom-anchored list · floating composer |
| Channel | captain face and name · Talk to captain · projects (description, CI/PR, edit, read again, remove) · add projects · Rename · Remove |
| New channel | name field · picked projects with CI/PR · project picker · one primary |
| Sheets (Model, Needs you) | grabber · titled groups · one primary per card |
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

**Play's tints** (`playTints`, from `Play.css` `--play-*`). Light tints are
deeper, so the dots hold 3:1 and names hold 4.5:1 on a light panel, and white
ink reads on them. Your bubble's text is `playOnTint` (`#15161a` dark,
`#ffffff` light). Every tint is checked by `src/theme/tokens.test.ts`.

| Tint | Dark | Light |
|---|---|---|
| grey | `#eceff2` | `#5a6068` |
| sky | `#5aa9ff` | `#1d62b5` |
| butter | `#ffc940` | `#7a5b00` |
| sage | `#4fd47e` | `#1b7a3d` |
| sand | `#ff9f43` | `#a6470a` |
| lilac | `#a985ff` | `#6034cc` |
| mint | `#2ee0c6` | `#0a7366` |
| peri | `#7f8fff` | `#3a47cc` |
| rose | `#ff70b0` | `#b3245f` |
| steel | `#8fb6dc` | `#355a80` |
| olive | `#b9dc4a` | `#4b6800` |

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
- Reduce Motion turns off the splash animation, word heat, the working breath
  and the read bar's easing, wake and flash.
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

Captains and coders carry a Dot matrix face (`DotCritter.tsx`): a body shape
quantised onto an LED grid with its eyes cut out, in its tint. A captain's is
saved with its channel; a coder's is fixed by its project's path. The phone
draws a still frame (`ui/dot-critter.ts` `dotGrid`), one round view per dot.

Icons are Solar Icons by 480 Design (CC BY 4.0), the Linear weight the
desktop uses, generated by `app/scripts/gen-solar-icons.ts`.

## Heat (from `ascii-heat.ts` and `Studio.css`)

- **Streamed words:** a word appended to the live reply starts at heat and
  cools to `text` over 900 ms. Each word cools on its own, so the reply reads
  as a warm leading edge.
- **ASCII (splash):** a cell whose shade ramp `" .·░▒▓█"` gets denser goes hot
  (heat), then warm (55% heat), then plain, over 0.7 s.

## Components and states

- **Captain row:** face (36) · name in bright · "N projects" dim · what it's
  doing on one line (coral when it needs you) · a coral count. Coder rows
  follow with their own face and "Coder". When selected it takes the wash
  strong. The `#channel` heading and a long press open the Channel screen.
- **User bubble:** the thread's tint (grey outside Play), radius 18,
  right-aligned, max 85% wide, `playOnTint` ink.
- **Captain reply (channel):** the captain's face (28) beside the reply, its
  name in its tint above; a reply that continues the one above drops both.
- **Message from / Reply from:** a caption line with the sender's small face
  and name and a chevron, closed until tapped; open, it shows the sender's row.
  A coder's reply ends with Open work, which opens that coder's thread.
- **Tool block:** a one-line summary ("Ran 1 command · read 2 files"); live,
  only the newest is open. The turn's last block reads "Worked for 12s · …".
- **Remembered folds** (desktop `remembered-toggle.ts`): what you opened or
  closed (tool blocks, Show all lines, Show full output, a diagram's Code tab,
  Message from) stays that way when the row scrolls back or the thread reopens.
- **Proof card** (desktop `ProofCard`): on the panel with radius 14. A header
  with the target's icon (globe, phone, monitor, terminal), "Proof" and the
  target in dim; the title in bright; the summary; each step with its glyph
  (done, failed, working while it runs) and its detail; up to four captures;
  then "**Passed** · 3/3 steps · 2 captures". One card per Proof, updated in
  place from plan to verdict.
- **Recording** (desktop `VideoCard`): the poster at the clip's own shape with a
  play mark and its length, then "name · plays on your computer". The phone
  has no player for these yet.
- **Math** (desktop `MathFormula`): `$…$`, `\(…\)`, `$$…$$`, `\[…\]` and
  ```math read as Unicode text (Greek, operators, super- and subscripts, a/b,
  √); display math is centred on its own line. TeX the phone can't read shows
  as written, as code, as KaTeX failures do on the desktop.
- **Code block label:** a fence's filename (```ts title=app.ts) replaces the
  language in its header.
- **Working line:** the turning mark, the desktop's rotating word
  ("Spelunking…") and the time so far; "Stopping…" or "Waiting for you"
  replace the word.
- **Assistant reply:** no box. GGText markdown at read size, code blocks on the
  code background with horizontal scroll and selectable text. Ordered lists
  number on from their first item, past code blocks indented under an item
  (`1. 1. 1.` reads 1, 2, 3). A reply over 8 KB shows its leading blocks and a
  plain "Show full output (N more blocks)"; a code block over 400 lines shows
  its head and a text "Show all N lines" (desktop `collapse.ts`).
- **Preview card** (desktop `CodePreview`): a closed ```mermaid, ```html or
  ```chart fence sits on the code background with radius 10. The header has
  the language in mono dim, Preview and Code tabs (the selected one on wash
  strong, bright ink), and Copy. While a fence still streams it stays a code
  block. A fence that can't be drawn says "Couldn't draw this: …" over its code.
  - *Diagram:* the desktop's ASCII box art (`mermaid.ts`), inked by cell kind
    as solid mixes of text toward the card (wires 52%, boxes 58%, arrows 66%,
    labels text secondary, edge labels text dim). It fits the card between 9
    and 12 pt of drawn text, then scrolls sideways. No draw-in animation.
  - *HTML page and chart:* a native web view (`WebPageView`) with page
    JavaScript off, the desktop's policy (inline styles and `data:` media only,
    no network) and the theme's card colour as its base. It grows with its
    page up to 480 pt, then scrolls inside; each page's height is remembered so
    a recycled row doesn't jump. Links open in the browser. Charts are static
    SVG (`chart-svg.ts`) in Play's tints in the desktop's order (sky, butter,
    sage, lilac, sand, mint, rose, peri, then steel), with dashed hairline grid
    lines, a border-ink baseline and text-muted labels. Their numbers are in a
    hidden table for VoiceOver.
- **Image in a reply:** a `data:` image draws as it is, a local file is read
  through the computer (`GET /image`, downscaled there) with its file name as
  a dim caption, and a web image is never fetched: it shows as "Couldn't show
  image: name" with the link. Images keep their aspect, up to the column wide
  and 480 pt tall.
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
- **Needs you tray** (desktop `PlayRequestsTray`): inside the composer's dock,
  above it, on the panel with a border outline and radius 14. The header is a
  44 pt row: coral `?`, "Needs you" in bright, "N requests" dim and a chevron;
  it folds. A captain's thread lists its whole channel's questions, a coder's
  only its own session's. Each row has the asker's face (24, needs mood), the
  question and who asked in their tint, then View (text) and, for a single
  confirm or a choice of up to three, one-tap answers: Reject plain and
  Approve primary, or the options with the recommended one last and primary.
  Three rows show, then "N more in Needs you". View opens the thread that
  asked, or the Needs you sheet for this thread's own question.
- **Ask card:**
  - It sits on the panel surface and shows the question, then the options as
    44 pt rows, then an Other field.
  - Its primary is "Answer" in bright.
  - Skip is a text button on the opposite side.
- **Plan review:**
  - A full-screen sheet with the plan markdown.
  - At the bottom: Accept (bright), Revise (plain), Reject (text, error ink,
    confirmation).
- **Read progress** (desktop `PlayReadProgress`, Channel screen): while a
  channel reads its projects, "Reading N projects…" and `done/total` in mono,
  then a Cascadia bar of `█` filling in the captain's tint (eased, with a
  `▓▒░` wake and a glint combing the rest), then a row per project with its
  own small bar and "read"/"reading". When the last one is read the bar
  flashes bright end to end once, the heading reads "All N projects read" with
  a check in the tint, and the face shows done. Reduce Motion draws the bar
  still at its true fill.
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
- VoiceOver walk of Pair → Drawer → Chat → Ask → Needs you
- Dynamic Type at AX3
- Reduce Motion
- offline and reconnect
- a daemon restart mid-stream
