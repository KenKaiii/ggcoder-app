# GG Coder Mobile: design

The phone app is Play on the go: the channels running on your own computer,
each channel's captain and the coders it sends work to. It opens on a home
screen of captains and channels, pushes a full-screen chat over it, and keeps the desktop Studio's look, with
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
  - *Fitts:* Send/Stop, the back key and every row are at least 44 pt and
    sit in the thumb zone. Destructive actions never sit next to the safe one
    at the same weight.
  - *Zeigarnik:* a session that needs you keeps its coral `?` until it's
    answered, on Home and on the chat's back key, so unfinished work stays
    visible.

## Evidence

- **Local (leads):** the desktop Studio sources. The palette is
  `gg-app/src/App.css:422-510`, the marks come from `StatusGlyph.tsx`, the heat
  from `ascii-heat.ts` and `Studio.css` (`ink-cool`), the splash from
  `BootSplash.tsx` plus `boot-face.ts`, the composer from
  `Composer.tsx`, and the transcript from `TranscriptRow.tsx`.
- **Structure:** a home screen with the machine and the channels (each
  captain, then its live coders, as `PlaySidebar.tsx` lists them, with its
  search), a pill
  title with the captain's face and `#channel` (or the coder's project), a `⋯`
  menu, right-aligned user bubbles in the captain's tint, the captain's
  replies under its face and name (`TranscriptRow.tsx` PlayAgentRow), and a
  floating composer.
- **Contrast:** `research/sheets/t3code.jpg` and `claude.jpg`. They have
  heavier chrome and more colour. We deliberately take neither.

## Thesis

**One quiet grey room where only fresh work is warm, and each captain keeps its own colour.** Surfaces are tinted greys:
Home and the chat sit on the panel, as the desktop's chat does, with the
glass behind sheets; cards in the chat (questions, Proofs, PRs, prompts) and
the composer sit on the darker field.
Edges are visible but quiet: the `border` token (about 20% ink) outlines the
prompt box, the model chip, the New session row and the selected session. The
`hairline` token stays faint for dividers only. The brightest ink is kept for what is going on right
now. Coral (`heat`) is the first hue, and it appears in exactly three places:

1. **New text:** was each streamed word wiping in coral. Replies now arrive whole (see
   Replies arrive whole), so this place is unused in the chat for now.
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

- *Home then chat* belongs because it is the platform-standard way to put
  every captain and channel one tap from the conversation, and one swipe
  back from it. That is the job.
- *Pill title* belongs because it carries the two facts that change between
  threads, who you're talking to and where, without a toolbar.
- *Dot faces* belong because they are Play's own device: each captain is a
  Dot matrix critter (`dot-critter.ts`), so a glance at Home says who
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
| Home | header (round computer key with its link dot; round Search and + keys) · Needs you row · channel list (#channel › coders) |
| Chat | floating keys over the chat (round back key, a pill with the face and #channel or project, round ⋯ key) · a bottom-anchored list that fills the screen and runs under the keys and the message row, frosted at both edges · the message row (+ key and pill field) |
| Channel | the chat's look: a glass back key floating over the panel, content frosting under it · a chat card for the captain (face and name; foot: project count, Talk to captain) · a chat card per project (head: path and CI/PR; name and description; foot: Edit, Read again, Remove as small keys) · add projects · Approvals (a key per kind of risky step) · Rename · Remove |
| New channel | name field · picked projects with CI/PR · project picker · one primary |
| Sheets (Model, Needs you) | grabber · titled groups · one primary per card |
| Onboarding (Welcome, Access, Pair) | one screen: nine critters swirling clockwise round the words · the step's words in the middle (the name and one line; the camera's row; where to find the code) · how pairing is going in the bottom pill, above the dock · a fixed dock: quiet keys over one primary |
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
| text dim | — | — | `--text-dim`: the phone uses text muted, so quiet ink is one grey |
| bright (now, primary fill) | `#fbfcfd` | `#07090b` | `--bright` |
| on bright | `#14161a` | `#f6f7f9` | `--on-bright` |
| heat | `#ff7a59` | `#b23a1c` | `--heat` |
| on heat | `#14161a` | `#ffffff` | `--on-heat` |
| error | `#ff7d70` | `#b8241a` | `--error` |
| warning | `#f0c75e` | `#855400` | `--warning` |
| wash soft (output box; no dim text on it) | `rgba(223,229,235,.06)` | `rgba(10,20,40,.05)` | `--wash` |
| well (list badge) | `rgba(0,0,0,.2)` | `rgba(10,20,40,.05)` | `--well` |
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
- Sizes: caption 11, meta 12, body 14, read 15, title 16, large 20, code 13,
  and display 38 at medium weight for the app's name on onboarding's Welcome step only.
  All scale with Dynamic Type.
- Line height is 1.6 for messages and replies, 1.45 for other reading
  and 1.3 for controls and headings.

**Spacing:** the desktop's 2 pt step: 4, 8, 12, 16, 20, 24. The screen gutter
is 16 and the row height is at least 44.

**Radius:** bubble 18, composer 18, panel 14, control 10, key 8, code 8,
inline 4, pill 999.

**Motion:**
- Ease out (`0.22, 1, 0.36, 1`): fast 150 ms, medium 260 ms, heat cool 900 ms.
- Reduce Motion turns off the splash animation, word heat, the working breath
  and the read bar's easing, wake and flash.
  The ring becomes a static mark, and heat becomes an instant colour.
- Working state: a 2px bar sweeps along the composer's top edge while GG, Ken
  or an autopilot review works (the desktop's beam). The working ring turns
  (a third of a turn per step, about 2 s a turn), the word pulses from text
  muted to text over 2.4 s, and the line fades in and out over 240 ms.
  Critter lines breathe while their critters work. Critters move as they
  do on the desktop (`ui/dot-critter.ts`, `pose`): they step while working,
  crouch, hop and squash when they need you, leap when done, breathe at rest,
  ears trailing a beat behind; a face's canvas reaches past its box so a leap
  is never cut off. Onboarding's critters swirl clockwise round the words on
  a ring, one turn in 36 s, each swaying a few degrees; the swirl carries on
  untouched from step to step, and they stay put under Reduce Motion. Its steps and states change with `useSwap`: the old words
  and keys sink out over fast, the new rise in over medium. While pairing
  the critters work; once paired they cheer for a beat (650 ms) and the
  screen fades into Home. Chat pushes over Home
  with the system's push and swipe back.

## Glyphs (from `StatusGlyph.tsx`)

There is one Cascadia column, 16 pt wide, in front of every session and every
tool row.

| State | Mark | Ink | Spoken |
|---|---|---|---|
| run | ring of 11 dashes, warm head, breathing | text, head heat | "Working" |
| ask | `?` | heat | "Needs you" |
| bad | Solar circled `×` | text dim | "Failed" |
| stop | Solar circled `×` | text dim | "Stopped" |
| ok | Solar `✓`, heavier stroke | text secondary | "Done" |
| idle | empty | n/a | "Idle" |

Captains and coders carry a Dot matrix face (`DotCritter.tsx`): hand-drawn on
one 16 × 16 dot grid (five bodies, four ears and four eye sets), its eyes cut
out, in its tint. Brightness is colour, not transparency: dim dots deepen,
lit ones lift toward white. Big faces (40 pt and up) get a bead's highlight
on each dot and a catchlight in each eye. A captain's face is saved with its channel; a
coder's is fixed by its project's path and never wears its captain's colour
family (sky, steel and peri; sage and mint; butter and sand). The phone runs
the desktop's frames (`ui/dot-critter.ts` `dotFrame`: blinks, glances, hops
and each mood's shine, ~11 a second on one shared clock) on Home while it's
on top, and a still frame elsewhere or with reduced motion. Each face is
drawn natively in one pass (`DotCanvasView`). Every face fits the same window
of the grid (ears to feet, plus room for its highest hop) into its box, so
nothing draws outside the box and all faces stand on one line.

Icons are Solar Icons by 480 Design (CC BY 4.0), the Linear weight the
desktop uses, generated by `app/scripts/gen-solar-icons.ts`.

Provider logos are the desktop's marks (`provider-marks.ts`: LobeHub icons,
MIT, and Simple Icons for Xiaomi), generated by
`app/scripts/gen-provider-marks.ts` into `assets/icons/providers`: a plain mark
tinted with the ink, and the brand's colours where it has them (Kimi's K stays
in the ink under its blue dot). Path data is written out in full because
CoreSVG can't read packed arc flags. A model with no mark gets the Solar server
glyph.

## Heat (from `ascii-heat.ts` and `Studio.css`)

- **Streamed words: not used in the chat now** (replies arrive whole; the
  engine below is kept, unused). It was: (desktop `useSmoothText.ts`, `streaming-markdown.ts`,
  Studio.css `ink-wipe`/`ink-cool`): the reply reveals at an even pace,
  draining whatever has arrived in about 250 ms and landing in whole words (a
  half-arrived word waits while more is coming). Each new word wipes in left
  to right behind a soft edge (solid to 33.4%, clear at 55%) over 420 ms on
  `cubic-bezier(.25,.6,.3,1)`, and cools from heat to its own colour over
  900 ms ease-out, so the reply reads as a warm leading edge. Only prose takes
  it (paragraphs, headings, list items, quotes); code, tables and math land
  as they are, and so do emoji, which draw in their own colours. While it
  streams, an open `**`, `*`, `` ` ``, `~~` or `[link](` at the tail is closed,
  and a table without its `|---|` line, a lone block marker or a short bare
  line wait for the next line. The ink paints through TextKit 2 rendering
  attributes, so a line never lays out again for it. Reduce Motion shows the
  text as it arrives.
- **ASCII (splash):** the bead face condenses from dust (1.2 s), holds
  0.3 s, then dissolves (0.9 s) as the backdrop fades off the app. A cell whose
  shade ramp `" .·░▒▓█"` (beads `·•●`) gets denser goes hot
  (heat), then warm (55% heat), then plain, over 0.7 s.

## Components and states

- **Home grid:** everything starts and ends on the 16 pt gutter: the
  computer key, the list's faces and the + key. There is no strip of faces
  above the list: the list is the whole screen.
- **Home header:** 60 pt tall. A 44 pt round key on the wash with the monitor
  icon and a 12 pt link dot (success connected, warning connecting, error
  otherwise, ringed in the panel); it opens Settings and says the computer's
  name to VoiceOver, with no name on screen. On the right, round Search and +
  (New channel) keys, 44 pt, 8 apart; Search held shows wash strong.
- **Link pill** (`ui/LinkPill.tsx`): the link to your computer, said in a
  small pill that floats at the bottom and moves nothing. 32 pt tall, system
  glass, the app's own critter at 20 pt (moving) and a word or two in meta
  medium. On Home it sits above the bottom safe area; in a chat it sits above
  the message row and rides up with the keyboard. Touches pass through it.
  - Connecting… (first time) and Reconnecting… (after the link has been up):
    butter critter, working.
  - No connection (the relay can't be reached): grey critter, failed.
  - Computer offline: grey critter, asleep.
  - Connected: sage critter, done, for 1.6 s, and only if the pill was
    already up. Then it leaves.
  - A wait under 700 ms shows nothing. It fades and rises 8 pt in over
    260 ms and sinks out the same way; under Reduce Motion it appears at once
    and the critter is still. Each new state is announced to VoiceOver.
  - Settings keeps the full sentence in its own row.
  - Pairing speaks through the same pill (`NotePill`), 8 pt above onboarding's
    dock: Pairing with <computer>… (butter, working), Paired with <computer>
    (sage, done) and what went wrong (grey, failed), in one short sentence of
    the app's own words, never the relay's. No status sits among the words.
- **Search:** a field on the `field` fill (44 pt, radius 10) under the header,
  "Channels, captains, coders" in text at 36%, a clear key once typed. It
  filters both the strip and the list as `PlaySidebar.tsx` does: a channel
  matches on its name, its captain's name or "team lead" and shows whole;
  otherwise a coder matches on its project or "coder". Nothing found reads
  "Nothing matches “x”."
- **Channel row:** a 52 pt face, 16 to the words, 12 above and below ·
  `#name` (title, semibold, bright) · "N projects" (meta, dim) · a coral
  count at the right of the name line · what the captain is doing under it
  (body, text secondary): "Leading N coders" while coders run, "Thinking"
  while it works alone, "Idle". A running line has the turning ring in front
  and pulses toward text; "Needs you" has a coral `?` and reads in coral.
  Holding opens the channel's page. Its live coders follow with a 36 pt face
  lined up under the channel's name (showing "needs you" while a question
  waits on it), the project (read, semibold), "Coder", what it's doing and its count.
- **Back key:** Chat's left key is a chevron back to Home, with the coral dot
  while a question elsewhere waits. Going back leaves the thread; its session
  stays open, so coming back is instant.
- **Dot faces:** drawn with Core Graphics at the screen's scale, each circle
  in its own tone, all inside the box.
- **Sideways scrollers** (tables, code, math, diagram and preview source, the
  ): the layout engine never widens scroll content to fit, so each one's
  content gets its width: a table's columns, or mono text's longest line. Its
  scroll view lays out in a row.
- **Transcript scroll bar:** hidden. Rows above get their real height only as
  they come near, so a bar would jump on each one; the rows themselves hold
  still.
- **Reading position:** while you scroll, the topmost row whose top is on
  screen stays exactly where the scroll put it, whatever resizes above it.
  The list checks that row's place on screen before and after every layout
  pass and moves the offset by the difference, so UIKit's own correction for
  a resized row is never applied twice. A recycled row draws its new message
  in its first render (state belongs to the message, not the cell), so it is
  never measured at the last message's height.
- **User bubble:** the thread's tint (wash outside Play), radius 18,
  right-aligned, max 85% wide, `playOnTint` ink, 14 × 10 inside. Transcript rows
  share one 16 pt gap, including answers and cards. A /command shows its name and a Ken prompt sent from his
  card shows "Sent to GG Coder", both in semibold. Answers pair each question
  with its chosen label inside the bubble. Queued messages stay readable with
  a dim “Queued” footer below the attachments and a 44 pt × when cancellable.
  Attachments are pills with a file icon and a border ring.
  Images sit above the bubble.
- **Reply bubble** (desktop `.play-own` / `.play-msg .assistant-text`): in Play,
  an agent's reply sits in a bubble on the wash, radius 18, 14 × 10 inside,
  hugging its text on the left when it's plain paragraphs; anything else (a
  list, quote, heading, code block, table or display math) takes the full
  width, since a hugging bubble measured list rows a line short. The foot
  (worked, time) lines up with the bubble's text. List markers sit on their
  item's first line.
- **No faces beside replies:** a reply is its bubble and nothing else, in a
  channel and in a coder's thread alike. The agent's face shows in the title
  bar, and in the working line while it works.
- **Message from / Reply from:** a caption line with the sender's small face
  and name, and nothing to open: what was sent stays out of the thread. The
  lead-in is one of a few wordings ("Message from", "Note from", "Sent by";
  "Reply from", "Answer from", "Heard back from"), picked by the message so
  it never changes. A coder's reply has Open work on the same line, which
  opens that coder's thread.
- **No tool blocks:** tool calls take no row in the chat. While they run,
  the working line says what's going on; a turn that ends on tool calls
  leaves only its foot.
- **Turn end:** "Worked for 12s · ran 1 command" (12 pt, text muted) goes under
  the turn's final reply, or stands alone when tool calls end the turn. The turn's time ("9:41 AM", "Yesterday 9:41 PM") sits under it,
  always shown (the desktop shows it on hover), centred in a 28 pt lane. There
  is no after-run status line.
- **Turn lane** (desktop `WorkingLineSlot`): the working line lives in a 28 pt
  lane under the chat's last row, the same height as a turn's time lane. When
  the turn ends on a reply or tool block that shows its time, the lane folds
  in that same frame and the leaving line fades over the time where it stood,
  so the chat doesn't move for it.
- **Remembered folds** (desktop `remembered-toggle.ts`): what you opened or
  closed (tool blocks, Show all lines, Show full output, a diagram's Code tab)
  stays that way when the row scrolls back or the thread reopens.
- **Keys** (desktop `.btn`, `ui/Button.tsx`): 8 pt corners, a wash fill,
  text secondary, medium weight; the primary is the bright fill with on-bright
  ink, `text` has no fill and `danger` is error ink. Three sizes, each with a
  hit of at least 44 pt: `sm` (the chat) looks 32 pt with 13 pt words and sits
  8 pt from its neighbour, `md` (sheets, the default) is 44 pt with 14 pt
  words, `lg` (a sheet's main actions) is 52 pt with 15 pt words. No outlines,
  no slabs.
- **Chat cards** (desktop `.chat-card`, `ChatCard.tsx`): a wash with a hairline
  ring and radius 14. The head is Cascadia 12 (an icon and the ref in text
  secondary, what it's about in text muted, a link such as "Open on GitHub" on the
  right) over a hairline; then the title at 14/500 or the body; then a foot
  over a hairline with "**State** · detail" (12 pt, the state semibold in text
  secondary, the detail muted) on the left and `sm` keys on the right. A
  resolved card folds to one line: its glyph, the word, the ref and the title.
  - *PR card:* branch icon, `owner/repo#n`, `head → base`, Open on GitHub;
    "**Open** · waiting on you" with Request changes and Ship it. Shipped,
    Closed and Approved (Merging while it runs) fold to the line.
  - *Ken's prompt:* "Prompt for GG Coder", the prompt in the reading face,
    then "Ken's suggestion" with Send to GG Coder, or "✓ **Sent to GG Coder**".
  - *Proof card* (desktop `ProofCard`): the target's icon (globe, phone,
    monitor, terminal), "Proof" and the target; the title; the summary; each
    step with its glyph (done, failed, working while it runs) and its detail;
    up to four captures; then "**Passed** · 3/3 steps · 2 captures". One card
    per Proof, updated in place from plan to verdict.
- **Recording** (desktop `VideoCard`): the poster at the clip's own shape with a
  play mark and its length, then "0:14 · name". A tap fetches it from the
  computer in 2 MB parts ("Loading 40%…"), caches it on the phone and plays it
  full screen in the system player; a failure shows "Couldn't play: …" under
  it. Recordings over 100 MB stay on the computer. A computer that can't send
  recordings (an older desktop, or the demo) keeps "name · plays on your
  computer" and the card stops responding to taps.
- **Math** (desktop `MathFormula`): `$…$`, `\(…\)`, `$$…$$`, `\[…\]` and
  ```math read as Unicode text (Greek, operators, super- and subscripts, a/b,
  √); display math is centred on its own line. TeX the phone can't read shows
  as written, as code, as KaTeX failures do on the desktop.
- **Code block** (desktop `CodeBlock`): the field with a hairline ring and
  radius 8. The head (44 pt to the finger, over a hairline) holds the
  filename from the fence (```ts title=app.ts) in Cascadia 13/500, the
  language's name ("TypeScript", `code-language.ts`) in a wash-strong pill,
  then quiet Wrap and Copy keys (26 pt looks, 12 pt icons, text muted; Wrap
  washed while on; Copy reads "Copied" for 1.5 s). The code sits on a wash at
  13/19 in text secondary beside its line numbers in text muted (dim
  measured 4.43:1 on the dark wash). Unwrapped (the
  phone's default) the numbers stay put while the code scrolls sideways;
  wrapped, each line is a row of its number and its text. A block over 400
  lines shows its head and a quiet underlined "Show all N lines".
- **Working line** (desktop `WorkingLine`): in Play, the thread's agent's
  face (24 pt, moving: this is the only place it shows in the chat, as the
  spinner), elsewhere a 12 pt turning ring; then the
  desktop's rotating word ("Spelunking…") pulsing, the time so far and "·
  step 2 of 5", 6 pt apart; spoken "GG is working". "Sending…" (no clock)
  shows from send until the run starts; "Stopping…", "Retrying…",
  "Interrupted" and "Waiting for you" replace the word, the last two in text
  and still. During Ken's own turn it is his.
- **Assistant reply:** no box. GGText markdown at read size (15) with line
  height 1.6 and 16 pt between blocks, 8 pt between a list's items; headings
  in text, bold, at 1.3, 1.18 and 1.08 with 1.3 leading; links in text,
  underlined; inline code in Cascadia on wash strong; italics in text
  secondary; a quote's rule at 18% ink; a rule at 10% ink. Top-level numbered
  items are step rows (desktop `ol > li`): the number (11 pt bold) in a 28×22
  well centred on the first line, the text 14 pt beside it, 10 pt above and
  below, hairlines between. Nested numbers and bullets sit in text dim.
  A run of paragraphs, headings and bullets is one native text
  (`markdown/prose.ts`): its gaps, indents and line heights are paragraph
  styles, so a long reply costs a few text views, not one per block. Text
  views are made ahead while the app is idle (`RichTextPool`). A plain table
  cell is a label.
  `[DONE:n]` markers become "✓ Step n completed" rows. Ordered lists number
  on from their first item, past code blocks indented under an item (`1. 1.
  1.` reads 1, 2, 3). A reply over 8 KB shows its leading blocks and a quiet
  underlined "Show full output (N more blocks)" (desktop `collapse.ts`).
- **Table** (desktop `.md-table`, `table.ts`): a grid. Each column is as wide
  as its longest cell (64–240 pt; a longer cell wraps between words), 10 pt
  side padding, hairlines between rows (border ink under the header), the
  header in text dim, cells in text secondary with inline Markdown. A
  comparison (three or more columns, every option cell ✓ or —) shows ✓ in
  success and — in text muted, its option columns centred. A wide table
  scrolls sideways.
- **Preview card** (desktop `CodePreview`): a closed ```html or ```chart fence
  takes the code block's frame: the language pill, Preview and Code as a
  segmented control (a hairline ring on the chosen tab, washed), and Copy.
  Code shows the numbered lines. While a fence still streams it stays a code
  block. A fence that can't be drawn says "Couldn't draw this: …" over its code.
  - *Diagram* (desktop `MermaidBlock`): a closed ```mermaid draws straight on
    the reply with no box, centred, as the desktop's ASCII box art
    (`mermaid.ts`), inked by cell kind as solid mixes of text toward the panel
    (wires 52%, boxes 58%, arrows 66%, labels text secondary, edge labels text
    dim). It fits the column between 10 and 13 pt of drawn text, then scrolls
    sideways. Under it a rule at 22% ink holds "mermaid · source · copy" in
    dim Cascadia 12 (source swaps to the source and back, remembered; copy
    reads "copied"). One that can't be drawn says "× couldn't draw this · …"
    over its source. No draw-in animation.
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
  image: name" with the link. Images fill the column at their aspect, up to
  400 pt tall, radius 14.
- **Time marker** (desktop `TimeMarker`, settled): above your messages only.
  "Started 9:41 AM" above the first, then "3 hours later · 9:41 AM" after 2
  hours or on a new day, centred on a `╶──  words  ──╴` Cascadia rule (rule in
  text dim, words in text muted; just the time when the words don't fit).
- **Critter line** (desktop `CritterLine`): a 16 pt Dot face and one 14 pt
  line in medium weight. Working: the face breathes and the text pulses
  (text secondary). Done and stopped: text dim. Failed: the face tipped over
  at 42%. Sub-agents ("Launched 3 critters to dig in…"), hooks, compaction,
  safety blocks ("Blocked for safety: lookalike name · reqeusts ×2") and plan
  decisions use it, with the desktop's rotating copy picked by the row's id.
- **Info:** a 12 pt line in text dim. **Task:** "Task: " in text muted and the
  title in semibold.
- **Error** (desktop `ChatErrorNotice`): no glyph. The headline at read size,
  semibold, in error (warning for limits, access and context); older errors
  read "Earlier: …" in text secondary. The guidance in text muted, and a 44 pt
  Details that opens the report.
- **Plan row:** "PLAN MODE" in Cascadia, bright, becoming APPROVED, REVISED or
  SHELVED once decided; the reason at 14 pt in text secondary.
- **Ken:** his critter and "Ken" (14 pt, bright) above his words; autopilot
  verdicts read as his desktop lines, whole.
- **Shell card** (desktop `ShellRun`): wash soft with a hairline ring. "$ cmd"
  in mono (the `$` dim), the output at 13 pt folded to its last 12 lines with
  Show all / Show less, then a footer: "Running · 12s", "exit N" or
  "Stopped", the time it took and a 44 pt Copy.
- **Message row:** a 44 pt round `+` key on the field fill, 8 pt, then a pill
  field (field fill, 22 pt corners, at least 44 pt tall, growing to 6 lines)
  that reads "Ask Kapitan" (the thread's agent; "Ask anything, @ to mention,
  / for commands" outside Play) in text at 36%. The working sweep runs along
  the pill's top edge.
  - Inside the pill, at its right foot: Send, a 32 pt circle with a 16 pt
    arrow, coral with a draft, wash and text dim when empty; or Stop, wash
    strong with a 12 pt bright square. A draft shows Send even while GG works
    (no Enter key to queue with).
  - `+` opens a card above the row: Photos, Files, and the model readout.
    Attachments sit in that card: images as 84 pt tiles with a 44 pt remove
    badge, files as pills with a border ring.
  - Needs you and an open question (below) are cards above the row too, each
    on the field fill with 18 pt corners. A question's Back and Next/Submit
    sit at its card's foot, and the pill then takes a typed answer.
  - The `/` and `@` menus: a hairline-ringed card titled Commands or Files,
    44 pt rows with an icon, the name and the detail dim, and "Loading
    commands…", "Searching files…" or "No files matching “x”".
- **Message row and the keyboard:** nothing hangs below the row, so it sits
  8 pt over the keyboard, or on the home-indicator inset when the keyboard is down.
  It rides the keyboard with the keyboard's own duration and curve, insetting
  the chat by the same lift so the row just above it stays just above it,
  pinned to the bottom or scrolled back. Opening and closing the keyboard
  returns the chat to where it was. A tap
  anywhere outside it puts the keyboard away at once (natively, beside every
  other gesture, so a tap on chat text doesn't wait for the text's gestures).
- **Model readout:** in the `+` card, right-aligned: the
  provider's logo, the model's short registry name ("Opus 4.5": a leading
  "Claude" is dropped) and its thinking level ("High", "X-High") when it has
  levels, in 12 pt text dim; "Plan mode" sits on the left while it's on.
- **Model sheet:** the desktop's provider order and names ("xAI (Grok)"),
  a logo per group and model, short names, thinking from Off up, and the
  current model in semibold.
- **Needs you strip** (desktop `PlayRequestsTray`, `RequestsTray.tsx`): inside
  the composer box, above the input, ruled off by a border-ink line. The head
  looks 34 pt in a 44 pt hit: an 8 pt coral dot, "Needs you" at 14/500, "N
  requests" muted 12 and a chevron that turns a quarter when folded (the fold
  is remembered). A captain's thread lists its whole channel's questions, a
  coder's only its own session's; a question already open in this thread's own
  panel is left out. Each row: the asker's face (24, needs mood), the question
  on one line at 14/500 with who asked under it in muted 12, then `sm` keys on
  the right that drop under the words only when both don't fit: for a single
  confirm or a choice of up to three, one-tap answers (Reject plain and
  Approve primary, or the options with the recommended one last and primary;
  a coder's risky step offers Reject, This job and Allow once). There is no
  View key: tapping the question opens the thread that asked, or the Needs you
  sheet for this thread's own question. "The plan is ready for you" (Review)
  and "A tool is asking you for something" (Answer) are rows in the same
  strip. Three requests show, then "N more in Needs you".
- **Approvals** (desktop `PlayApprovalToggles`, Channel screen): under the
  projects, one watcher-style key per kind of risky step (Pushes, Merges,
  Branch deletes, Installs, Dependency edits, .env edits), wrapping. Lit
  (pressed, green dot) means coders ask first; off means that kind goes ahead
  without asking in the channel. A press shows at once and goes back, with the
  reason under the keys, if saving fails. Hidden while the channel has no
  projects, and with a desktop too old to send the list.
- **Question** (desktop `AskPanel`, `Ask.tsx`): an open `ask_user` question is
  asked inside the composer box, above the input, never twice.
  - The head: "QUESTION" (11 pt semibold, text muted), a "1/3" badge when
    there are pages, and a close × (24 pt look, 44 pt hit) that cancels it.
  - The question at 15/500, its detail and "Select one or more options." in
    text muted, then the options: 44 pt or taller rows with a 22 pt ringed
    number key in Cascadia, the label at 14 and the hint in muted 12, a coral
    "Recommended" badge and a check once picked. A pick rings the row in text
    muted on a wash.
  - The panel is capped at 45% of the screen (25% with the keyboard up) and
    scrolls inside, so the input stays in view.
  - Free text goes in the composer's own input, whose placeholder says what to
    do ("Type your own answer, or pick an option above"). `+` and attachments
    hide, and Send becomes Back (`sm`) and Next or Submit (`sm` primary).
  - In the chat an open question draws nothing. Answered, it leaves one
    bubble in your usual colour on the right with the answers ("Ken: …" when Ken answered);
    cancelled, the muted line "This question was cancelled, so it no longer
    needs an answer."
  - The Needs you sheet has no composer: its option rows answer a single
    choice on tap; a multi-select or your own words take an Answer key.
- **Chat header:** three keys floating over the chat, 16 pt from the sides
  and 8 pt apart, each 44 pt on a solid fill (wash over the panel) so they
  read over whatever scrolls behind. Left: a round back key, with a coral dot
  when something elsewhere needs you. Beside it, hugging its words: a pill
  with the thread's face (28 pt; its dot is the link to your computer, as on
  Home's computer key) and one line, `#channel` or the coder's project, at 14
  pt medium in bright (outside Play, the session's title, a 12 pt turning
  ring before it while GG works). Right: a round ⋯ key for the session's
  options. The captain's name and the link's state are in the pill's spoken
  label.
- **Glass and edge blur** (the reference is WhatsApp on iOS 26; GGText
  `GlassView`, `FrostView`, `KeyboardDockView`): the chat fills the screen and
  scrolls under the header and the message row.
  - The header's keys, the title pill, the `+` key and the message field are
    the system's Liquid Glass (`UIGlassEffect`, regular): the chat shows
    through them and tints them. No fill of our own on these.
  - Behind the header and the message row is a progressive blur of our own
    (`FrostView`): nothing at the band's chat-side end, growing to full at the
    screen's edge. It is blur only. It adds no tint and no dimming, so a band
    is never darker than the chat behind it: where nothing is behind it, it
    measures as the page colour exactly. The system's scroll edge effect is
    switched off on the chat's list, because it dims what it blurs. The band
    under the message row rides up with it when the keyboard opens.
  - Before iOS 26 the controls are a thin material; the bands are the same.
    Reduce Transparency is honoured by the system's glass, and makes the bands
    solid panel.
  - The list is inset by the message row's height natively, so its last row
    rests above it and follows it as it grows or the keyboard lifts it.
- **Holding your place:** once you scroll by hand, the row you are reading
  stays where it is on screen whatever changes around it: rows above taking
  their real height, a row's content changing, or the whole transcript being
  refreshed. The list never moves on its own to another part of the chat.
  While the chat is still hidden for opening it takes no touches, so it
  always appears at its newest message.
- **Opening a chat:** the thread's face (72 pt, moving) waits in the middle
  of the screen (a turning ring outside Play). The chat is drawn hidden,
  already pinned to its newest message, and fades in over 260 ms once its
  rows have had 160 ms to settle there, as the face fades out. It never
  appears at another position and then moves.
- **Replies arrive whole** (`store/turn.ts` `withheldReplies`): the chat
  never shows a reply as it is written. While GG works there is only the
  working line. A finished message shows when something follows it (a tool
  call, a question) or the run ends; the turn's last reply lands in the same
  frame the working line leaves, so one fades out as the other fades in. A
  run that was cut off shows what it had.
- **Arriving** (`ui/Motion.tsx` `Arrive`, `store/turn.ts` `arrivals`): a row
  that arrives at the chat's tail while you watch fades in over 260 ms and
  rises 8 pt: your message, a reply, a finished turn's "Worked for…" and
  time. Rows met while scrolling, history loaded above and a thread loading
  show whole at once, and so does everything under Reduce Motion.
- **Pinned:** the working line holds its place on every frame while rows
  above it arrive or grow. The list re-pins its last row against
  the layout's own height in the pass that resized the row (UIKit's content
  size follows a pass later, and pinning against it let the line drop by the
  new text's height for a few frames).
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

## Notifications and sounds

- **When:** a run finishes ("Finished"), however short, or GG starts
  waiting on the user: a question, a plan review, a new Play request ("Needs
  you"). Never per message. One "needs you" per thread in 30 seconds, so a
  coder's question and its Play request don't buzz twice. The computer decides
  (ggcoder `phone-bridge/push.ts`) and the open app plays the same moments as
  sounds (`app/src/store/cues.ts`).
- **What it says:** the banner's title is where it happened (the project
  folder, "Chat", or the Play channel and project); the body names the thread:
  "Finished: Fix the login", "Needs you: …", "site asks: Ship it?". It's sealed
  on the computer and opened on the phone by the notification extension; if it
  can't be opened (the phone hasn't been unlocked since it started) the banner
  stays "GG Coder · Open GG Coder to see what's new."
- **Tap:** opens that thread as the chat (over Home), or the Play channel's
  page when there's no thread. While the app is open, banners stay hidden and
  the sound plays instead.
- **Sounds:** two gentle tones made by `app/scripts/gen-sounds.py`, pleasant
  enough to hear twice, never a ring. `gg-done` is two warm notes a major third
  apart (C5, E5); `gg-ask` is one note leaning up into G5 with a faint echo.
  Both fade in softly, last 0.6 s and peak under 40% volume. They play as
  system sounds, so the ring switch silences them and they never interrupt
  other audio.
- **Settings › Notifications:** On / Off, then the kinds as chips (Finished,
  Needs you, Sound). If the phone's Settings turned notifications off, the
  section says so and offers "Open Settings". If permission was never asked,
  it offers "Allow notifications". The app asks once on its own, right after
  the first pairing. **Settings › Sounds:** On / Off for sounds in the app.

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
- VoiceOver walk of Pair → Home → Chat → Ask → Needs you
- Dynamic Type at AX3
- Reduce Motion
- offline and reconnect
- a daemon restart mid-stream
