# Console UI: design definition

Date: 2026-12-01. Status: proposed, waiting for the owner's approval. Scope: the page served by `src/console/page.ts` (three screens: Systems, Import from SAP Logon, Logs).

This document defines the design so that an implementer makes no design decision. Where it is silent, copy the reference mockup. Where the two disagree: **tokens, CSS and DOM structure come from the mockup; words come from the i18n table in section 10; behaviour comes from this document.**

- Reference mockup: [`console-ui-mockup.html`](console-ui-mockup.html). Self-contained, placeholder data, a state picker at the top (mockup only). Open it in a browser and compare each state at 900x650, at 375 wide, and in dark mode.
- The CSS between `CONSOLE CSS: BEGIN` and `CONSOLE CSS: END` in the mockup is the authoritative stylesheet. Copy it verbatim into the `CSS` constant.
- The `<svg class="sprite">` block in the mockup is the authoritative icon set. Copy it verbatim into the page skeleton.

## 1. Direction

**Achromatic utility with signal lamps.** The window is a quiet, neutral tool: a cool grey ground, white panels, near-black type, the operating system's own typeface, one near-black primary button per screen. Colour appears in one place only: the state of a thing (a connection test, a log entry, an import row, a notice).

Why it fits these users:

- **They read status lights already.** SAP GUI lists (SM59 connection test, job overview, ALV) mark each line with a green, yellow or red light. Here each system carries the same kind of lamp at the start of its row: grey ring (not tested), spinner (testing), green disc with a check, amber triangle, red disc with a cross. Shape and word differ per state, so colour is never the only signal.
- **They look at the bottom bar for "saved".** SAP GUI reports "Data was saved" in the status bar. The page has a status bar pinned to the bottom of the window: it carries the standing note, then "Saved S4D" or "Deleted S4D", then the action bar of the import. No toast, no timer.
- **They know systems by SID and client.** The system name is set in a monospace face, like the SID in the SAP GUI status bar, next to "Client 100". Monospace has one job on the page: things the user types literally (names, addresses, paths, tool names).
- **Many are not technical.** Everything is inline: no modal, no native `confirm()`, no hidden menus. Buttons carry words, not bare icons. Errors appear next to the field or the row that caused them and say what to do.
- **It must feel like a small native utility.** System font stack (Segoe UI on Windows, San Francisco on macOS), `theme-color` so the app-mode title bar matches the ground, a top bar with three sections, no hero, no decoration, no web font (the CSP forbids it anyway).

Method (for the record): app-screen run of the taste skill, style `achromatic-ledger`, seed 482839673, kind `devtools`, screens `settings,list`. Adaptations, each forced by the brief: system fonts instead of Geist (no external requests), no sidebar (three sections fit a top bar), a dark theme derived from the style's neutral darks (the page must follow `prefers-color-scheme`), blue-grey ground `#f2f4f7` as the style's "face". Signature elements: the lamp and the status bar. Sentence case is used everywhere (both design skills ask for it; it also reads naturally in Portuguese).

## 2. Design tokens

All values are CSS custom properties on `:root`. Dark values apply under `@media (prefers-color-scheme: dark)`. `color-scheme: light dark` is set on `:root`.

### 2.1 Colour

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--ground` | `#f2f4f7` | `#111111` | Window background, top bar, status bar, `pre` blocks, log row hover |
| `--surface` | `#ffffff` | `#1b1b1b` | Cards, inputs, secondary buttons, the glyph inside filled lamps |
| `--raised` | `#e9ecf1` | `#262626` | Active nav item, button hover, segmented track, confirm strip, panels, disabled button fill |
| `--border` | `#dde1e7` | `#2e2e2e` | Card edges, top bar and status bar rules, tab rule |
| `--rule` | `#ebeef2` | `#262626` | Rules between rows inside a card |
| `--control` | `#c5cad3` | `#4a4a4a` | Button and select borders, dashed frame of empty states |
| `--field` | `#868e9a` | `#858585` | Input and checkbox borders, the idle lamp ring (3:1 or more) |
| `--text` | `#101418` | `#f4f4f4` | Primary ink |
| `--muted` | `#555e6b` | `#b4b4b4` | Secondary text, hints, placeholders, meta |
| `--primary` | `#15191e` | `#f4f4f4` | Primary button fill, checked checkbox, progress value |
| `--primary-hover` | `#2c333c` | `#d9d9d9` | Primary button hover and active |
| `--on-primary` | `#ffffff` | `#111111` | Primary button label |
| `--focus` | `#1d5fbf` | `#8ab4ff` | Focus ring |
| `--ok` | `#1f7a3d` | `#4cc27a` | Green lamp |
| `--warn` | `#9a5b00` | `#e3ad3e` | Amber lamp |
| `--fail` | `#b3261e` | `#f47c7c` | Red lamp, field errors, danger buttons |
| `--ok-bg` / `--ok-line` / `--ok-ink` | `#e6f5ea` / `#b7dfc2` / `#0f4a25` | `#14281b` / `#25492f` / `#9be3b5` | Success banner, saved-row flash |
| `--warn-bg` / `--warn-line` / `--warn-ink` | `#fff6e0` / `#f1d48c` / `#6f3d00` | `#2b2210` / `#5a4516` / `#f2cd7a` | Warning banner, warning chip |
| `--fail-bg` / `--fail-line` / `--fail-ink` | `#fdecea` / `#f2b8b3` / `#8a1c16` | `#2d1718` / `#5e2b2d` / `#ffb1b1` | Error banner |
| `--chip-bg` / `--chip-ink` | `#e9ecf1` / `#333b47` | `#2a2a2a` / `#d6d6d6` | Neutral chip |

Contrast pairs checked (WCAG 2.x relative luminance). Text needs 4.5:1, UI boundaries and icons 3:1.

| Pair | Light | Dark |
| --- | --- | --- |
| `--text` on `--surface` / `--ground` / `--raised` | 18.50 / 16.79 / 15.62 | 15.66 / 17.17 / 13.76 |
| `--muted` on `--surface` / `--ground` / `--raised` | 6.56 / 5.96 / 5.54 | 8.31 / 9.11 / 7.30 |
| `--on-primary` on `--primary` / `--primary-hover` | 17.65 / 12.76 | 17.17 / 13.38 |
| `--focus` on `--surface` / `--ground` | 6.10 / 5.54 | 8.25 / 9.04 |
| `--field` on `--surface` / `--ground` | 3.31 / 3.00 | 4.67 / 5.12 |
| `--ok` on `--surface` / `--ground` | 5.37 / 4.88 | 7.63 / 8.37 |
| `--warn` on `--surface` / `--ground` | 5.43 / 4.92 | 8.46 / 9.27 |
| `--fail` on `--surface` / `--ground` / `--raised` | 6.54 / 5.93 / 5.52 | 6.58 / 7.21 / 5.78 |
| `--surface` on `--fail` (solid danger button label) | 6.54 | 6.58 |
| `--ok-ink` on `--ok-bg` | 9.18 | 10.41 |
| `--warn-ink` on `--warn-bg` | 8.33 | 10.30 |
| `--fail-ink` on `--fail-bg` | 8.13 | 9.76 |
| `--chip-ink` on `--chip-bg` | 9.55 | 9.88 |

Decorative lines (`--border`, `--rule`, `--control`) sit at 1.1 to 1.9:1 on purpose: they separate surfaces and do not carry meaning. Every control that needs its edge to be found (inputs, checkboxes) uses `--field`.

### 2.2 Type

- `--font`: `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`
- `--mono`: `ui-monospace, "SF Mono", "Cascadia Mono", Consolas, Menlo, "Liberation Mono", monospace`
- Weights: 400 (text), 500 (labels, buttons, nav, tabs, row headline of the import), 600 (h1, h2, system name, brand, `dt` of the export panel, result headline).
- Sentence case everywhere. No uppercase transform. Letter spacing 0, except h1 (-0.01em) and the brand (0.02em).
- `font-variant-numeric: tabular-nums` on every number that lines up or updates (`.num`, log time, duration, counts in segmented buttons).

| Role | Size / line height | Weight | Face |
| --- | --- | --- | --- |
| Page title (h1) | 22 / 28 | 600 | font |
| Section title (h2: form title, empty state title, export panel title) | 17 / 24 | 600 | font |
| Body, buttons, labels, inputs, nav | 15 / 22 | 400 or 500 | font |
| System name | 15 / 22 | 600 | mono |
| Input text for names, addresses, clients | 14 / (control height) | 400 | mono |
| Tool name or request path in a log row | 14 / 20 | 400 | mono |
| Small: hints, meta, file line, status bar, result text, log time, log details, table header | 13 / 18 | 400 | font (addresses, paths and `pre` in mono) |
| Chip | 12 / 20 | 500 | font |

Four text sizes (22, 17, 15, 13) plus the chip at 12 and mono inputs at 14. Nothing below 12.

### 2.3 Space, radius, border, shadow, focus

- Spacing scale (px): 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32. Gutter `--gut`: 24 (16 at 600px and below). Gap between page blocks: 16. Card row padding: 14 16 (import rows 12 16). Form padding: 20 16. Field gap: 16. Label to input: 6.
- Control height `--h`: 36 (44 at 600px and below). Small buttons and the top-bar controls: 32.
- Radius: `--r-card` 8 (cards, banners, panels), `--r-ctl` 6 (buttons, inputs, selects, nav items, confirm strip, `pre`), `--r-in` 4 (inner button of a segmented control), 999 (chips, progress bar).
- Borders: 1px solid. Empty-state frames: 1px dashed `--control`, transparent fill.
- Shadows: none. Nothing floats. (`.input[aria-invalid=true]` uses a 1px inset box-shadow as a second border line, not as elevation.)
- Focus ring: `outline: 2px solid var(--focus); outline-offset: 2px` on `:focus-visible` for every interactive element. Log row buttons use `outline-offset: -2px` so the ring stays inside the card. `h1:focus { outline: none }` is allowed because h1 receives focus only from script (section 11).

### 2.4 Motion tokens

- `--ease`: `cubic-bezier(.2, 0, 0, 1)`.
- All motion is listed in section 8. Only `transform`, `opacity` and one background-colour flash are animated. `transition: all` is never used.

## 3. Layout

### 3.1 Frame (every screen)

```
+--------------------------------------------------------------+
| [mark] ABAP ADT MCP   (Systems) Import  Logs      [English v] |  top bar, 48px, bottom rule
+--------------------------------------------------------------+
|  page: .wrap (max content 960px, gutter 24px, centred)        |
|  banners (0..n)                                               |
|  title row: h1 ................................ [actions]     |
|  sub line / file line                                         |
|  card(s)                                                      |
|                                                               |
+--------------------------------------------------------------+
| status bar (sticky bottom): message ............ [actions]    |  min 44px, top rule
+--------------------------------------------------------------+
```

- `body` is a flex column of at least the viewport height: top bar, `main` (flex 1), status bar (sticky, `bottom: 0`).
- `.wrap`: `max-width: 1008px` including two 24px gutters, centred. At the typical 900px window the content is 852px wide. One left edge and one right edge for everything.
- Page padding: 24px top, 32px bottom. Blocks are 16px apart.
- `html { scroll-padding: 128px 0 80px }` so a focused control never hides under the sticky import toolbar or the status bar.

### 3.2 At about 900x650

- Systems: the first screen shows the title row, the file line and four to six rows (a row is 66px without a test result, about 104px with one).
- Import: title, sub line, file line, then a card whose toolbar (search, filter, select-all, bulk client) sticks to the top of the window while the rows scroll. The status bar holds the summary and the Import button.
- Logs: title row with Refresh and Export, tabs, one description line, file line, filter row, then the list. The first log row starts at about half the window height.

### 3.3 Breakpoint: 600px and below (must work at 375px)

One breakpoint. At `max-width: 600px`:

- `--h: 44px`, `--gut: 16px`.
- Top bar wraps to two rows: brand and language select on the first, the three nav items on the second (equal widths, 36px tall).
- Title row: h1 on its own line, the action buttons below it, each growing to fill the row.
- System row: the actions move under the body (column 2). Ghost buttons use 10px side padding so Test, Edit and Delete fit on one line.
- Form: Name and Address take the full width; Client and Language stay side by side.
- Import: the toolbar is not sticky; the three per-row fields stack; the row state moves under the body.
- Logs: the header row of the table is hidden; each entry becomes two lines (line 1: lamp, tool or request, duration, chevron; line 2: time, system, result). Details stack label over value.
- Status bar: buttons grow to fill the row; the progress bar takes a full line.
- No horizontal page scroll at 375px (checked in the mockup: `scrollWidth` equals `clientWidth`).

## 4. Shared components

Class names are those of the mockup. Each component lists every state.

### 4.1 Top bar (`header.bar`)

- Brand: mark icon (18px) and the text `ABAP ADT MCP` (not translated, `translate="no"`). Not a heading, not a link.
- Nav (`nav.nav`, `aria-label` = `navLabel`): three `<a>`: `#/systems`, `#/import`, `#/logs`. Resting: `--muted`. Hover: `--text` on `--raised`. Current: `--text` on `--raised` and `aria-current="page"`. The Import screen marks Import as current. The Logs trace route (`#/logs/trace`) marks Logs.
- Language switcher (`.select` wrapping `select#lang`): 32px tall, options `English` (`en`) and `Português` (`pt-BR`), `aria-label` = `uiLanguage`, a chevron icon positioned over the right edge (`pointer-events: none`). Hover: `--raised`. Changing it re-renders the current screen in place and keeps drafts, results, selections and filters.
- Token missing: the nav is hidden (`hidden`), the language select stays at the right.

### 4.2 Buttons (`.btn`)

| Variant | Rest | Hover | Active | Use |
| --- | --- | --- | --- | --- |
| default | `--surface`, 1px `--control`, `--text` | `--raised` | `--border` | Secondary actions |
| `.primary` | `--primary`, `--on-primary` | `--primary-hover` | `--primary-hover` | One per screen at most |
| `.ghost` | transparent, no border | `--raised` | `--border` | Edit, Delete in a row; Clear log |
| `.danger` | text `--fail` | as its base variant | as base | Delete, Clear log |
| `.danger.solid` | `--fail` fill, `--surface` label | `filter: brightness(.92)` | same | The confirming button of a destructive action |
| `.small` | 32px tall, 12px side padding | | | Inside banners, the file line, toolbars |

- Disabled (`:disabled` or `aria-disabled="true"`): `--raised` fill, `--border` edge, `--muted` label, default cursor. Legible on purpose. Use `aria-disabled="true"` (and ignore the click in script) for a button that becomes busy while it has focus, so focus is not lost: Test connection, Refresh, Import, Save, Download.
- A button with an icon puts the icon first, 6px gap. No icon-only buttons exist in this design.
- Links that look like buttons (`<a class="btn">`) are used when the action is navigation: "Import from SAP Logon", "Cancel" and "Back to systems" in the import, "Add a system by hand" in the no-file state.

### 4.3 Banners (`.banner`)

Structure: icon, `.txt` (flex 1, wraps anywhere), optional `.btn.small` at the right (wraps under the text on narrow windows). Placed at the top of the page, above the title row, 16px apart.

| Kind | Class | Icon | Role | Used for |
| --- | --- | --- | --- | --- |
| Neutral | `.banner` | `i-lock` | `status` | Configuration comes from environment variables |
| Warning | `.banner.warn` | `i-warn` | `alert` | 409 conflict (with Reload), import finished with failures (with Test the imported) |
| Error | `.banner.fail` | `i-fail` | `alert` | Invalid JSON on disk (with Reload and the parser message in `.detail`, monospace), a failed load (with Try again), a failed delete, a failed clear, a failed export |
| Success | `.banner.ok` | `i-ok` | `status` | Import finished with no failure (with Test the imported) |

Inside the form, the same `.banner.fail` (margin 0) is the save-error slot (section 5.4).

### 4.4 Status bar (`footer.status`)

- Sticky at the bottom, `--ground` fill, top rule, 13/18 text in `--muted`, minimum 44px tall.
- `.msg` (flex 1) holds the message. The element that carries the message has `role="status"`.
- Idle: the standing note of the screen, no icon (`applies`, `importIdle`, `logsFooter`).
- Done (`.status.done`): green `i-ok` icon and the message in `--text` (`savedNote`, `deletedNote`, `exportDone`, `clearDone`). It stays until the next user action that changes something (opening a form, starting a delete, a new save, changing screen), then returns to idle. No timer.
- Right side: Logs shows `updatedAt` in tabular figures. Import shows its buttons and, while running, a `<progress>`.
- Only write the message into the DOM when it differs from what is shown, so a re-render does not make a screen reader announce it twice.

### 4.5 Lamps and icons

- Every icon is `<svg class="ic" aria-hidden="true"><use href="#i-NAME"/></svg>`, 16px, stroke 1.5, `currentColor`. Lamps add `.lamp` (18px in system and import rows, 16px in log rows) and a colour class.
- Lamp states: `.lamp.idle` + `i-idle` (not tested, waiting), `.lamp.busy` + `i-spin` (rotates), `.lamp.ok` + `i-ok`, `.lamp.warn` + `i-warn`, `.lamp.fail` + `i-fail`, `.lamp.quiet` + `i-check` (a log entry that went fine: grey, so only problems carry colour), `.lamp.warn` + `i-lock` (a call refused by policy).
- Add `.pop` to a lamp when it changes from busy to a result (section 8).

### 4.6 Chips (`.chip`)

20px tall pill, 12/20, weight 500, never wraps or shrinks. Neutral: `--chip-bg` / `--chip-ink` (Default, Read-only with a 12px lock icon, Through SAProuter, Already in your list). `.chip.warn`: Address missing. One row never carries two chips that say the same thing.

### 4.7 Empty frames (`.card.dashed` > `.empty`)

A dashed frame where the data will appear: h2, one or two short paragraphs in `--muted`, optional ordered list, optional path in monospace (`.path`, selects whole on click), actions at the bottom. Left aligned. Used for: first run, token missing, no SAP Logon file, no systems in SAP Logon, logging off, no log entries.

### 4.8 Segmented control (`.seg`), tabs (`.tabs`), select (`.select`), search (`.search`)

- Segmented: a `role="group"` with an `aria-label`, buttons with `aria-pressed`. Pressed: `--surface` fill and `--text`. Counts inside use `.n` (muted, tabular).
- Tabs (Logs only): a `role="group"` with `aria-label`, two buttons with `aria-pressed`, on a full-width 1px rule; the pressed one has a 2px bottom line in `--text`.
- Select: native `<select>` with `appearance: none`, explicit `background-color` and `color`, a chevron icon over the right edge.
- Search: a `<label class="search">` with a visually hidden text (`.sr`), a search icon at the left, an `input type="search"`.

## 5. Systems screen (`#/systems`, also the empty hash)

### 5.1 Title block

- Title row (`.head`): `h1` = `systems`. Right: `<a class="btn" href="#/import">` with `i-import` + `importFromLogon`, then `<button class="btn primary">` with `i-plus` + `add`.
- Both actions are hidden when: the configuration is read-only (`state.source === 'env'`), the file has a parse error, a form is open, or the list is empty (the empty state carries them).
- File line (`.fileline`): the word `file`, then `state.file` in `.path`.

### 5.2 List (`ul.card` of `li.row`)

Row grid: lamp (18px) | body (1fr) | actions (auto). Rows are separated by a 1px `--rule` line.

- Line 1 (`.line1`): `.name` (the system name), then chips: `default` when `entry.default` is truthy; `readOnlyChip` with a lock icon when `entry.policy && entry.policy.readOnly`.
- Line 2 (`.meta`, wraps): `.url` (`entry.url`), then `clientN` when `entry.client` is set, then the sign-in label, then, for a row that cannot be edited here, `.note` with a lock icon and `byHandHint` (the `{file}` is the base name of `state.file`).
- Sign-in label: `authSso` when `s.editable`; else `authBasic` when the lower-cased `entry.authType ?? entry.auth` is `basic`, `authOauth` when it is `oauth`, otherwise that raw string.
- Actions (`.acts`):
  - Editable (SSO) row, not locked: `test` (default button), `edit` (ghost), `delete` (ghost danger).
  - Row of a `basic` or `oauth` entry, or any row when the configuration is read-only: `test` only.
  - Each button has `aria-label` = its text, a colon or space, and the system name (`Test connection: S4D`, `Edit S4D`, `Delete S4D`).
- Result (`.result`, `aria-live="polite"`, spans columns 2 to 3; hidden while empty).

Test states of a row:

| State | Lamp | Test button | Result text |
| --- | --- | --- | --- |
| Not tested | idle ring | enabled | empty |
| Testing | spinner | `aria-disabled="true"` | `testing` |
| `level: ok` | green | enabled | `<b>testOk</b>` + space + `testNoSignIn`, then `.d` with the server text |
| `level: warn` | amber | enabled | `<b>testWarn</b>` + space + `testNoSignIn`, then `.d` with the server text |
| `level: fail`, any other level, or a request error | red | enabled | `<b>testFail</b>`, then `.d` with the server text or the error message |

Test results live in a map keyed by system name and survive re-renders (language switch, saving another system, leaving and returning to the screen). Drop the result of a system when it is saved, renamed or deleted. Painting a result updates only that row's lamp, button and result node, never the whole page.

### 5.3 Delete confirmation (inline)

Clicking Delete replaces the row's `.acts` with a `.confirm` strip that spans the whole row (`role="group"`, `aria-label` = `confirmDelete`):

- Text: `confirmDelete` (ink), then `confirmDeleteNote` (muted, 13/18).
- Buttons: `cancel` (default), then `confirmDeleteGo` (`.danger.solid`).
- Focus moves to Cancel. Escape cancels. Only one confirmation is open at a time; opening a form closes it.
- Cancel: the strip goes away, focus returns to the row's Delete button.
- Confirm: `DELETE`. On success the row disappears, the status bar shows `deletedNote`, focus moves to h1. On failure the strip closes and an error banner shows the server message (409: warning banner with `conflict` and Reload).

### 5.4 Form (inline, inside the list card)

Position: when editing, the form replaces that system's row; when adding, it is the last item of the card (or the only one). One form at a time. Title (h2): `formAdd` or `formEdit`.

Field order and layout (6-column grid, 16px gaps):

| # | Field | Span | Control | Hint | Validation (client) | Error key |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `name` | 2 | text, mono, required, `autocomplete="off"`, `spellcheck="false"` | `nameHint` | matches `^[A-Za-z0-9.-][A-Za-z0-9_.-]{0,39}$` | `errName` |
| 2 | `url` (label "Address") | 4 | text, mono, required, `inputmode="url"`, `autocomplete="off"`, `spellcheck="false"`, placeholder exactly as today | `urlHint` | `new URL(value)` succeeds and its protocol is `https:` or `http:` | `errUrl`, followed by the example address in monospace |
| 3 | `client` | 3 | text, mono, `.short` (max 120px), `inputmode="numeric"`, `autocomplete="off"` | `clientHint` | empty, or exactly three digits | `errClient` |
| 4 | `language` | 3 | text, mono, `.short`, `maxlength="2"`, `autocomplete="off"`, `spellcheck="false"` | `languageHint` | empty, or exactly two letters | `errLanguage` |
| 5 | `default` | row | checkbox + `isDefault` | | | |
| 6 | `readOnly` | row | `fieldset` with `legend` = `policy`, checkbox + `readOnlySystem` | | | |
| 7 | Save error slot | row | `.banner.fail`, `role="alert"`, hidden while empty | | | |
| 8 | Actions | row | `save` (primary, submit), `cancel` (default) | | | |

- Labels sit above the inputs (`<label for>`), hints below (`aria-describedby`). The checkbox and its text share one `<label class="check">`, so the whole line is the hit target.
- Validation: the form has `novalidate`. On submit, check the fields in order. For each invalid field set `aria-invalid="true"`, replace its hint by `<p class="err">` (red `i-fail` icon + message) with the same id, and focus the first invalid field. Clear a field's error on its next `input` event (restore the hint). Do not validate on blur.
- Save: while the request runs, Save has `aria-disabled="true"` and shows the `i-spin` icon before its label. On success: the form closes, the row appears in place with class `saved` (flash), the status bar shows `savedNote`, focus goes to that row's Edit button. On error: the form stays open with the typed values; the save error slot shows the server message. On 409: the slot shows `conflict` and a Reload button; Reload closes the form and reloads the state.
- Cancel (or Escape inside the form): the form closes; focus returns to the Edit button of the row, or to Add system.
- Opening: focus the Name field when `matchMedia('(pointer: fine)').matches`, otherwise the form's h2 (`tabindex="-1"`), so a phone does not open its keyboard at once. Scroll the form into view (`block: 'nearest'`).
- Typed values are kept in `editing.draft` on every `input` event and used to rebuild the form after a language switch or a screen change, so nothing typed is lost.
- Policy checkbox when `state.policyEditable` is false: `disabled`, keeps its checked state, its text turns `--muted`, and a `.locked` note (lock icon + `policyReadOnly`) sits under it, linked with `aria-describedby`. The entry's policy is then sent unchanged, as today.

### 5.5 Banners of this screen

- `state.source === 'env'`: neutral banner with `envSource`. No Add, no Import, no Edit, no Delete. Test stays.
- `state.parseError`: error banner with `parseError`, the parser message in `.detail`, and `reload`. No list, no empty state, no Add.
- 409 from a delete: warning banner with `conflict` and `reload`.
- Any other failed request outside the form: error banner with the server message. A failed first load adds `retry`.
- When an error banner appears, scroll to the top of the page.

### 5.6 Empty and first run

When the file has no system, no form is open, there is no parse error and the configuration is not read-only: a dashed frame with h2 `emptyTitle`, paragraph `emptyText`, an ordered list (`emptyStep1`, `emptyStep2`, `emptyStep3`; it is a real sequence, so a native `<ol>` with numbers), and two actions: `<a class="btn primary" href="#/import">` with `i-import` + `importFromLogon`, and `<button class="btn">` `addByHand` (opens the add form in place of the frame). The title-row actions are hidden, so the screen has one primary.

When the configuration is read-only and the file has no system: the dashed frame holds only the paragraph `emptyLocked`.

While the first load is running, render the top bar, the title and nothing else. The server is local and answers in milliseconds; a skeleton would only flicker.

### 5.7 Token missing or refused

When there is no token, or any request answers 401: hide the nav, render only a dashed frame with `h1` = `tokenMissingTitle` (17/24) and the paragraph `tokenMissing`. No status bar.

## 6. Import from SAP Logon (`#/import`)

Data: `GET /api/saplogon` returns `{ files, proposals }`. Fetch it each time the screen is opened without an import model, and on "Look again". Keep the model (selection, edits, search, filter) while the user visits other screens; drop it after "Back to systems" or "Cancel".

Hidden entirely (only the neutral `envSource` banner shows) when the configuration is read-only.

### 6.1 Model

For each proposal build one row:

- `description`, `systemId`, `notes`, `needsUrl` from the proposal.
- `name` (editable, starts as `proposal.name`), `url` (editable, starts as `proposal.entry.url` or empty), `client` (editable, starts empty).
- `added`: true when `proposal.entry.url` equals (case-insensitive) the `url` of a system already in the file. Such a row cannot be selected. A proposal whose `exists` is true but whose address is not in the file is a different system with a taken name: it can be selected, and its Name field then fails validation until the user renames it.
- `sel` (selected), `err` (per field), `result` (`null`, `pending`, `saving`, `ok`, `fail`), `message`.

Order: by `description` (falling back to `systemId`), case-insensitive, with `localeCompare`.

### 6.2 Title block

`h1` = `importTitle`. Sub line: `importSub`. File line: `importReadFrom`, `files[0]` in `.path`, then `importMoreFiles` when more than one file was read.

### 6.3 Toolbar (`.tools`, sticky inside the card on wide windows)

Row 1:
- Search (`.search`): filters as the user types (no debounce needed for under 500 rows). Matches a case-insensitive substring of description, system ID, name or address. The input is never re-created while typing.
- Segmented filter (`aria-label` = `importShow`): `importNew` (rows that are not `added`; the default), `importSelected`, `importAll`. Each shows its count.

Row 2 (`.bulk`):
- A checkbox labelled `importSelectShown` with the number of selectable rows now shown. Checked when all of them are selected, `indeterminate` when some are. Clicking selects or clears exactly the shown, selectable rows.
- `importBulkClient` label, a 96px input (three digits), and the button `importBulkSet` with the number selected. The button writes the typed client into every selected row (an empty value clears them). It is disabled when nothing is selected or the value is neither empty nor three digits.

### 6.4 Row (`li.irow`)

Grid: checkbox (18px) | body | state.

- Checkbox (`.pick`), and `<label class="desc" for>` with the description: the whole description toggles the row.
- Meta line (`.meta`): system ID in monospace; while the row is not selected, the proposed address (`.url`); chips: `importRouter` (neutral) when `notes` has `saprouter`; `importNoUrl` (`.chip.warn`) when `needsUrl` and the address is still empty; `importAdded` (neutral) when `added`.
- Row states:

| State | Checkbox | Extra |
| --- | --- | --- |
| Not selected | unchecked | Two-line row |
| Selected | checked | `.edit` grid under the body: Name (180px), Address (1fr), Client (96px), each with a visible `<label>`. Under Address: the hint `importRouterHint` for a SAProuter row |
| Selected, invalid | checked | The invalid field has `aria-invalid="true"` and an `.err` line under it: `errName`, `errNameTaken` (name equal, ignoring case, to a system in the file or to another selected row), `errUrl` (or `importNoUrlHint` when the address is empty on a `needsUrl` row), `errClient` |
| Already in your list | disabled, unchecked | Description in `--muted`, chip `importAdded`, no fields |
| Waiting (import running) | checked, disabled | `.state`: idle ring + `importWaiting`. The meta line shows the final name and address; no fields |
| Importing | checked, disabled | `.state`: spinner + `importSaving` |
| Imported | disabled | `.state`: green lamp + `importOk`. The row becomes "already in your list" for later runs |
| Not imported | checked, enabled | `.state.t-fail`: red lamp + `importFail`; fields shown; `.err.rowerr` under them with the server message |

- Editing a field writes into the model on `input` and clears that field's error. It never re-renders the list.
- Toggling a checkbox re-renders that row only, then updates the counts, the select-all checkbox and the status bar.

### 6.5 Status bar of the import

- Nothing selected: message `importIdle`; buttons: `<a class="btn" href="#/systems">` `cancel`; primary `importGo` with 0, disabled.
- Selection: message `importSummary`, plus `importMissing` when selected rows still lack an address. Buttons: Cancel and primary `importGo`.
- Pressing Import validates every selected row. If any is invalid: mark the fields, switch the filter to Selected, focus the first invalid field, set the message to `importFix`. Nothing is sent.
- Running: message `importRunning`, a `<progress max value>` (`aria-label` = `importProgress`), the primary button `aria-disabled`. Cancel is hidden. There is no Stop: each save is a local file write that takes milliseconds.
- After a run: Cancel becomes `importBack`.

### 6.6 Running the import

For each selected row, in list order, one at a time:

1. `PUT /api/systems/<name>` with `{ version, entry, create: true }`, where `entry` is `{ url }` plus `client` when it is not empty. `version` is `state.version`; after each success replace `state` with the response, so the next request carries the new version.
2. Success: row `ok`.
3. 409: reload the state (`GET /api/state`). If a system with this name now exists, the row is `fail` with the server message. Otherwise the file had changed outside: retry this row once with the new version; a second failure makes the row `fail`.
4. 401: stop, show the token screen.
5. 422, 400, 403 and any other answer: row `fail` with the server message; continue with the next row.
6. A network error (the console was closed): stop; every remaining row is `fail` with the error message.

When the loop ends:

- No failure: success banner `importDoneAll`, with the button `importTest`. Selection is cleared; the filter returns to New.
- Some failures: warning banner `importDoneSome`, with the button `importTest` when at least one row was imported. The failed rows stay selected with their fields open; the filter switches to Selected.
- `importTest` goes to `#/systems` and starts Test connection on each imported system, four at a time. It is a button, never automatic, because it contacts the systems.
- Focus moves to the banner's text (`tabindex="-1"`).

### 6.7 Other states of the import

- Loading: a card with `.loading` (spinner + `importLoading`, `role="status"`).
- Request failed: error banner with the message and `retry`.
- No SAP Logon file (`files` is empty): dashed frame, h2 `importNoFileTitle`, paragraph `importNoFile`, the path in `.path`, actions `<a class="btn primary" href="#/systems">` `addByHand` (opens the add form on arrival) and `<button class="btn">` with `i-refresh` + `importLookAgain`. The path is `logonPathWin` when `navigator.userAgent` contains `Windows`, `logonPathMac` when it contains `Mac`, else `logonPathLinux` (see open point 1 in section 13).
- File read but no proposal: dashed frame, h2 `importNoSystemsTitle`, paragraph `importNoSystems`, the same two actions.
- Search without a match: inside the card, under the toolbar, a paragraph `importNoMatch` and a small button `importClearSearch`.
- Filter New is empty because everything is already added: paragraph `importNoneNew`. Filter Selected with nothing selected: paragraph `importNoneSelected`.

## 7. Logs screen (`#/logs` for the audit, `#/logs/trace` for the trace)

The question this screen answers: what failed, and why. So it opens on the audit, with problems only, for the last 24 hours.

### 7.1 Title block

- Title row: `h1` = `logsTitle`. Right: `refresh` (default button, `i-refresh`), `exportOpen` (default button, `i-download`, `aria-expanded`). Export is hidden when the log does not exist.
- Tabs (`aria-label` = `logsKind`): `logsAudit`, `logsTrace`. They are links in behaviour: clicking sets the hash to `#/logs` or `#/logs/trace`.
- One description line (`.sub`): `logsAuditSub` or `logsTraceSub`.
- File line: `file`, the response's `file` in `.path`, its size (section 7.6), and at the right the Clear control (section 7.5). Size and Clear are hidden when the log does not exist.

### 7.2 Filters (`.filters`, one wrapping row)

| Control | Values | Default | Query parameter |
| --- | --- | --- | --- |
| Segmented (`aria-label` = `importShow`) | `logsProblems`, `logsAll` | Problems | `problems=1` when Problems |
| System select (`aria-label` = `logsSystem`) | `logsAllSystems`, then each name in `state.systems` | All | `destination` |
| Period select (`aria-label` = `logsPeriod`) | `logsHour`, `logsDay`, `logsWeek`, `logsEver` | Last 24 hours | `since` = now minus 1 hour, 24 hours or 7 days, as ISO; none for Everything |
| Search (`logsToolLabel` and `logsToolPh` on the audit; `logsUriLabel` and `logsUriPh` on the trace) | free text | empty | `tool`, sent 300ms after the last key |

Every change fetches again with `limit=200`. Filters are kept per log kind while the page is open. They are not written to the URL (the window has no address bar).

### 7.3 List (`.card.log.audit` or `.card.log.trace`)

Header row (`.lhead`, `aria-hidden`, hidden on narrow windows): audit `colWhen`, `colTool`, `logsSystem`, `colResult`, `colTook`; trace `colWhen`, `colRequest`, `logsSystem`, `colStatus`, `colTook`. The duration header is right aligned over its values.

Each entry is an `li` with a full-width `<button class="lbtn" aria-expanded>`; newest first, as the API returns them.

Audit entry:

| `outcome` | Lamp | Result text |
| --- | --- | --- |
| `ok` | `.lamp.quiet` + `i-check` | `outOk` in `--muted` (`.out.fine`) |
| `error` | `.lamp.fail` + `i-fail` | `outError` |
| `denied` | `.lamp.warn` + `i-lock` | `outDenied` |
| `unavailable` | `.lamp.warn` + `i-warn` | `outUnavailable` |
| anything else | `.lamp.idle` + `i-idle` | the raw value |

Cells: time, tool name (mono), system (mono, muted), result, duration.

Trace entry:

| `status` | Lamp | Status text |
| --- | --- | --- |
| below 400 | `.lamp.quiet` + `i-check` | the number, muted |
| 400 to 499 | `.lamp.warn` + `i-warn` | the number |
| 500 and above | `.lamp.fail` + `i-fail` | the number |
| missing (an `error` and no status) | `.lamp.fail` + `i-fail` | `outNoAnswer` |

Cells: time, method (muted) and URI (mono, one line, ellipsis at the end; the full text is in the details), system, status, duration.

Expanded details (`.ldet`, a `<dl>`; only the rows whose value exists):

- Audit: `detMessage` (`message`), `detErrorKind` (`errorKind`, mono), `detGate` (`gate`, mono), `detRetried` (`yes` or `no`, only when `retried` is defined), `detArgs` (`JSON.stringify(args, null, 2)` in a `<pre tabindex="0">`).
- Trace: `colRequest` (method and full URI, mono), `outError` (`error`), `detReqHeaders` and `detResHeaders` (one `name: value` per line in a `<pre tabindex="0">`).
- No value at all: one line `detNone`.
- Several entries may be open at once. A new fetch closes them all.

Foot of the card (`.lfoot`):

- `more` is false: `logsShowing`.
- `more` is true and the limit is below 5000: `logsMore` and the button `logsShowMore`, which fetches again with the next limit of 200, 500, 1000, 2000, 5000.
- `more` is true at 5000: `logsMax`, no button.

Under the card (`.sub`): `logsTruncated` when `truncated`; `logsSkipped` when `skipped` is above zero.

### 7.4 States of the list

- First load: a card with `.loading` (spinner + `logsLoading`).
- Refresh, or a filter change with rows on screen: keep the rows; the Refresh button is `aria-disabled` and shows the spinner icon; replace the rows when the answer arrives; update `updatedAt`.
- Request failed: error banner with the message and `retry`; keep the rows that were on screen.
- No file (`exists` is false): dashed frame, h2 `logsOffAuditTitle` or `logsOffTraceTitle`, paragraph `logsOffAudit` or `logsOffTrace`, then the response's `file` in `.path`. No filters, no Export, no Clear. The two logs differ: the audit is on by default (the file appears with the agent's first call; `MCP_AUDIT_FILE=off` turns it off), the trace is off until `MCP_ADT_TRACE_FILE` is set.
- Exists, no entry, Problems on: dashed frame, h2 `logsNoProblemsTitle`, paragraph `logsNoProblems`, buttons `logsShowAll` (switches to All) and, when the period is the last hour or 24 hours, `logsLookBack` (sets the period to 7 days).
- Exists, no entry, another filter active: dashed frame, h2 `logsNoneTitle`, paragraph `logsNone`, button `logsReset` (All, all systems, Everything, empty text).
- Exists, no entry, no filter at all: dashed frame, h2 `logsEmptyTitle`, paragraph `logsEmpty`.

### 7.5 Export and Clear

Export for support. The title-row button toggles a `.panel` placed between the title row and the tabs (`role="group"`, `aria-label` = `exportOpen`):

- h2 `exportOpen`; hint `exportText`; a `<dl>` with `exportIncluded` / `exportIncludedText` and `exportRemoved` / `exportRemovedText`; hint `exportCaution`.
- Buttons: primary `exportGo` with `i-download`, then `cancel`. When the list shows no entry, the primary is disabled and the hint `exportNothing` replaces `exportCaution`.
- `exportGo`: `GET /api/logs/export` with the same `kind`, `destination`, `tool`, `problems` and `since` as the list (no `limit`). Build a `Blob` from `content` (type `application/x-ndjson`), create an object URL, click a temporary `<a download="filename">`, revoke the URL. Then close the panel and show `exportDone` in the status bar. A failure shows an error banner.
- Opening the panel moves focus to its h2 (`tabindex="-1"`); closing returns focus to the Export button. Escape closes it.

Clear:

- When `state.policyEditable` is true: a `.btn.ghost.danger.small` `clearOpen` at the right of the file line. Clicking it opens a `.panel` under the file line (`role="group"`, `aria-label` = the question): the question `clearAuditAsk` or `clearTraceAsk`, the note `clearNote` (`{file}` = base name of the log file), buttons `cancel` then `clearAuditGo` or `clearTraceGo` (`.danger.solid`). Focus goes to Cancel; Escape cancels and returns focus to Clear log.
- Confirm: `DELETE /api/logs?kind=<kind>`; the answer is the new (empty) page. Show `clearDone` in the status bar. A 403 or any failure shows an error banner with the server message.
- When `state.policyEditable` is false (or the state is unknown): no button. Under the file line, a `.locked` note with the lock icon and `clearLocked`.

### 7.6 Formats

- Time: `new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })`. An invalid `ts` is shown as it is.
- Duration from `durationMs`: under 1000, a whole number and `ms`; from 1000, seconds with two decimals (one decimal from 10 seconds). Format the number with `Intl.NumberFormat(lang)` and fixed fraction digits. A non-breaking space, then the unit in `<small>` (muted). Missing: a muted hyphen.
- Size from `sizeBytes`: under 1024, bytes and `B`; under 1048576, whole `KB`; else `MB` with one decimal. Non-breaking space before the unit.
- `updatedAt`: hours, minutes and seconds of the last successful fetch, with `Intl.DateTimeFormat`.

### 7.7 Status bar of the logs

Message: `logsFooter` (idle), or `exportDone` / `clearDone` (done state). Right: `updatedAt`.

## 8. Motion and micro-interactions

| What | Property | Duration | Easing | Reduced motion |
| --- | --- | --- | --- | --- |
| Button, nav and select hover | background-color, border-color, color | 120ms | ease-out | off |
| Form, confirm strip, panel, log details appearing | `rise`: translateY(-4px) to 0 and opacity 0 to 1 | 140ms | `--ease` | off (appears at once) |
| Lamp turning from spinner to a result | `pop`: scale .6 to 1 and opacity 0 to 1 | 160ms | `--ease` | off |
| Spinner | `spin`: rotate 360deg, repeating | 800ms | linear | off: the three-quarter ring stands still; the word ("Testing…") carries the state |
| Saved row | `flash`: background from `--ok-bg` to none, once | 1200ms | ease-out | off: the status bar still reports the save |
| Log row chevron | rotate 90deg when expanded | 120ms | ease-out | off |

- Nothing animates on page load or on a screen change.
- Under `@media (prefers-reduced-motion: reduce)` every animation and transition is removed (one global rule in the CSS).
- Pressed feedback is the `:active` fill; there is no scale on press.
- Every state change is immediate; animations never delay an action and can be interrupted.

## 9. Icons

Inline SVG only, in one hidden sprite at the top of `<body>`. Grid 16x16, stroke 1.5px, round caps and joins, `currentColor`, no fill (set by the `.ic` class). The three result lamps carry their own fill and cut their glyph in `--surface` through inline `style` attributes, because CSS classes do not reach inside `<use>`. There is **no `xmlns` attribute**: the page test rejects that string, and HTML does not need it.

```html
<svg class="sprite" aria-hidden="true">
  <symbol id="i-mark" viewBox="0 0 16 16"><rect x="1.75" y="3.75" width="6" height="8.5" rx="1.5"/><path d="M7.75 8h2.5"/><circle cx="12.25" cy="8" r="2"/></symbol>
  <symbol id="i-plus" viewBox="0 0 16 16"><path d="M8 3.5v9M3.5 8h9"/></symbol>
  <symbol id="i-lock" viewBox="0 0 16 16"><rect x="3.25" y="7" width="9.5" height="6.5" rx="1.5"/><path d="M5.5 7V5.25a2.5 2.5 0 0 1 5 0V7"/></symbol>
  <symbol id="i-chev" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></symbol>
  <symbol id="i-chev-r" viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></symbol>
  <symbol id="i-search" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.25"/><path d="M10.25 10.25l3.25 3.25"/></symbol>
  <symbol id="i-refresh" viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.67"/><path d="M13 2.5V5h-2.5"/></symbol>
  <symbol id="i-download" viewBox="0 0 16 16"><path d="M8 2.5v8M4.75 7.5L8 10.75l3.25-3.25M3 13.5h10"/></symbol>
  <symbol id="i-import" viewBox="0 0 16 16"><path d="M8 2.5v7.5M5 7l3 3 3-3"/><path d="M2.75 9.5v2.25a1.5 1.5 0 0 0 1.5 1.5h7.5a1.5 1.5 0 0 0 1.5-1.5V9.5"/></symbol>
  <symbol id="i-check" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-6.5"/></symbol>
  <symbol id="i-idle" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.25"/></symbol>
  <symbol id="i-spin" viewBox="0 0 16 16"><path d="M8 1.75A6.25 6.25 0 1 0 14.25 8"/></symbol>
  <symbol id="i-ok" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" style="fill:currentColor;stroke:none"/><path d="M4.9 8.3l2.1 2.1 4.1-4.5" style="stroke:var(--surface);stroke-width:1.75"/></symbol>
  <symbol id="i-warn" viewBox="0 0 16 16"><path d="M8 2.1l6.1 10.8H1.9z" style="fill:currentColor;stroke:currentColor;stroke-width:2"/><path d="M8 6.2v3.1M8 11.6v.1" style="stroke:var(--surface);stroke-width:1.75"/></symbol>
  <symbol id="i-fail" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" style="fill:currentColor;stroke:none"/><path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" style="stroke:var(--surface);stroke-width:1.75"/></symbol>
</svg>
```

| Icon | Where |
| --- | --- |
| `i-mark` | Brand in the top bar (18px) |
| `i-plus` | Add system |
| `i-import` | Import from SAP Logon |
| `i-lock` | Read-only chip, "edit by hand" note, locked policy note, locked clear note, neutral banner, a log call refused by policy |
| `i-chev` | Every select |
| `i-chev-r` | Log row expander (rotates when open) |
| `i-search` | Search fields |
| `i-refresh` | Refresh, Look again |
| `i-download` | Export for support, Download the file |
| `i-check` | A log entry that went fine |
| `i-idle`, `i-spin`, `i-ok`, `i-warn`, `i-fail` | Lamps; `i-ok`, `i-warn` and `i-fail` also lead banners, field errors and the done status |

Creating an icon from script without a namespace string (which would contain a forbidden address): keep one prototype in the static skeleton and clone it.

```html
<svg class="ic" id="icp" aria-hidden="true" hidden><use href="#i-plus"/></svg>
```

```js
const icp = document.getElementById('icp');
function icon(name, cls) {
  const s = icp.cloneNode(true);
  s.removeAttribute('id'); s.removeAttribute('hidden');
  s.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
  s.firstChild.setAttribute('href', '#i-' + name);
  return s;
}
```

## 10. Copy: `src/console/i18n.ts`

The table is the complete new content of `MESSAGES`: both languages get exactly these keys. Placeholders in braces are replaced at run time with `split('{x}').join(value)` (never `String.replace` with a string pattern, because a system name may contain `$`). pt-BR is Brazilian Portuguese. No message contains an em dash, a `$`, a `<`, or an address with its scheme and two slashes. ` ` is a non-breaking space; write it as that escape in the TypeScript strings.

Removed keys: `empty`, `auth`, `byHand`, `saved`, `deleted`.

Status column: K = kept as is, C = changed text, N = new key.

### 10.1 Shell

| Key | en | pt-BR | |
| --- | --- | --- | --- |
| `title` | ABAP ADT MCP console | Console ABAP ADT MCP | C |
| `skip` | Skip to content | Pular para o conteúdo | N |
| `navLabel` | Sections | Seções | N |
| `navSystems` | Systems | Sistemas | N |
| `navImport` | Import | Importar | N |
| `navLogs` | Logs | Registros | N |
| `uiLanguage` | Display language | Idioma da tela | N |
| `reload` | Reload | Recarregar | K |
| `retry` | Try again | Tentar de novo | N |
| `cancel` | Cancel | Cancelar | K |
| `yes` | Yes | Sim | N |
| `no` | No | Não | N |
| `tokenMissingTitle` | Open the console again | Abra o console de novo | N |
| `tokenMissing` | This window lost its connection to the console. Close it, then ask your agent to “open the abap-adt-mcp console”, or run npx abap-adt-mcp ui. | Esta janela perdeu a conexão com o console. Feche-a e peça ao seu agente para “abrir o console do abap-adt-mcp”, ou execute npx abap-adt-mcp ui. | C |

### 10.2 Systems

| Key | en | pt-BR | |
| --- | --- | --- | --- |
| `systems` | SAP systems | Sistemas SAP | K |
| `file` | File | Arquivo | K |
| `add` | Add system | Adicionar sistema | K |
| `importFromLogon` | Import from SAP Logon | Importar do SAP Logon | N |
| `edit` | Edit | Editar | K |
| `delete` | Delete | Excluir | K |
| `test` | Test connection | Testar conexão | K |
| `testing` | Testing… | Testando… | K |
| `testOk` | The system answers. | O sistema responde. | N |
| `testWarn` | It answers, with a warning. | Responde, com um aviso. | N |
| `testFail` | No connection. | Sem conexão. | N |
| `testNoSignIn` | This test does not sign in. | Este teste não faz login. | N |
| `default` | Default | Padrão | C |
| `readOnlyChip` | Read-only | Somente leitura | N |
| `clientN` | Client {n} | Mandante {n} | N |
| `authSso` | Browser sign-in (SSO) | Login pelo navegador (SSO) | C |
| `authBasic` | User and password | Usuário e senha | N |
| `authOauth` | OAuth | OAuth | N |
| `byHandHint` | Edit by hand in {file} | Edite à mão em {file} | C |
| `applies` | Changes reach the running server a few seconds after you save. | As alterações chegam ao servidor em execução poucos segundos depois de salvar. | C |
| `savedNote` | Saved {name}. The running server picks it up within seconds. | Sistema {name} salvo. O servidor em execução o reconhece em segundos. | N |
| `deletedNote` | Deleted {name}. | Sistema {name} excluído. | N |
| `confirmDelete` | Delete {name}? | Excluir {name}? | C |
| `confirmDeleteNote` | The agent stops using it within seconds. The previous file stays next to it as a .bak copy. | O agente deixa de usá-lo em segundos. O arquivo anterior fica ao lado, como cópia .bak. | N |
| `confirmDeleteGo` | Delete system | Excluir sistema | N |
| `envSource` | The systems in use come from environment variables (SAP_SYSTEMS or SAP_URL), so this window only shows the file. To manage systems here, remove those variables from the MCP server configuration. | Os sistemas em uso vêm de variáveis de ambiente (SAP_SYSTEMS ou SAP_URL), então esta janela só mostra o arquivo. Para gerenciar os sistemas aqui, remova essas variáveis da configuração do servidor MCP. | C |
| `parseError` | The file is not valid JSON, so the server keeps its previous systems. Fix the file by hand, then reload. | O arquivo não é um JSON válido, então o servidor mantém os sistemas anteriores. Corrija o arquivo à mão e recarregue. | C |
| `conflict` | The file changed outside this window. Reload to see what is in it now. | O arquivo mudou fora desta janela. Recarregue para ver o conteúdo atual. | C |
| `emptyTitle` | Add your first SAP system | Adicione seu primeiro sistema SAP | N |
| `emptyText` | The agent can only work in the systems listed here. No password is stored: you sign in later, in your browser. | O agente só trabalha nos sistemas listados aqui. Nenhuma senha é guardada: você faz login depois, no navegador. | N |
| `emptyStep1` | Add a system: bring it from SAP Logon, or type its address and client. | Adicione um sistema: traga-o do SAP Logon ou digite o endereço e o mandante. | N |
| `emptyStep2` | Test the connection. | Teste a conexão. | N |
| `emptyStep3` | Go back to the agent. It can use the system a few seconds later. | Volte ao agente. Ele pode usar o sistema poucos segundos depois. | N |
| `addByHand` | Add a system by hand | Adicionar um sistema à mão | N |
| `emptyLocked` | No system in the file. | Nenhum sistema no arquivo. | N |

### 10.3 Form

| Key | en | pt-BR | |
| --- | --- | --- | --- |
| `formAdd` | Add a system | Adicionar um sistema | N |
| `formEdit` | Edit {name} | Editar {name} | N |
| `name` | Name | Nome | K |
| `nameHint` | Short name the agent uses, for example DEV or S4D. | Nome curto que o agente usa, por exemplo DEV ou S4D. | C |
| `url` | Address | Endereço | C |
| `urlHint` | The HTTPS address of the system, the same one Eclipse ADT uses. | O endereço HTTPS do sistema, o mesmo que o Eclipse ADT usa. | C |
| `client` | Client | Mandante | C |
| `clientHint` | Three digits, for example 100. Leave it empty to use the system’s default client. | Três dígitos, por exemplo 100. Deixe vazio para usar o mandante padrão do sistema. | N |
| `language` | Language | Idioma | C |
| `languageHint` | Two letters, for example EN. Optional. | Duas letras, por exemplo PT. Opcional. | N |
| `isDefault` | Default system: the agent uses it when you do not name one | Sistema padrão: o agente o usa quando você não indica outro | C |
| `policy` | Agent access | Acesso do agente | C |
| `readOnlySystem` | Read-only: the agent cannot change anything in this system | Somente leitura: o agente não pode alterar nada neste sistema | C |
| `policyReadOnly` | Locked. The agent opened this window, so it cannot change its own limits. To change this, open the console yourself: run npx abap-adt-mcp ui. | Bloqueado. Foi o agente que abriu esta janela, então ele não pode mudar os próprios limites. Para mudar isto, abra o console você mesmo: execute npx abap-adt-mcp ui. | C |
| `save` | Save system | Salvar sistema | C |
| `errName` | Use 1 to 40 letters, digits, dots, hyphens or underscores, not starting with an underscore. | Use de 1 a 40 letras, dígitos, pontos, hifens ou sublinhados, sem começar com sublinhado. | N |
| `errNameTaken` | This name is already in your list. Choose another one. | Este nome já está na sua lista. Escolha outro. | N |
| `errUrl` | Type the full address, starting with https. Example: | Digite o endereço completo, começando com https. Exemplo: | N |
| `errClient` | The client has three digits, for example 100. | O mandante tem três dígitos, por exemplo 100. | N |
| `errLanguage` | The language has two letters, for example EN. | O idioma tem duas letras, por exemplo PT. | N |

### 10.4 Import

| Key | en | pt-BR | |
| --- | --- | --- | --- |
| `importTitle` | Import from SAP Logon | Importar do SAP Logon | N |
| `importSub` | SAP Logon knows the server and the instance number, but not the web address or the client. Each address below is a guess (port 443 plus the instance number): test the connection after you import. | O SAP Logon conhece o servidor e o número da instância, mas não o endereço web nem o mandante. Cada endereço abaixo é um palpite (porta 443 mais o número da instância): teste a conexão depois de importar. | N |
| `importReadFrom` | Read from | Lido de | N |
| `importMoreFiles` | and {n} more | e mais {n} | N |
| `importLoading` | Reading SAP Logon… | Lendo o SAP Logon… | N |
| `importSearch` | Search | Buscar | N |
| `importSearchPh` | Search by description, system ID or address… | Busque por descrição, ID do sistema ou endereço… | N |
| `importShow` | Show | Mostrar | N |
| `importNew` | New | Novos | N |
| `importSelected` | Selected | Selecionados | N |
| `importAll` | All | Todos | N |
| `importSelectShown` | Select all shown ({n}) | Selecionar todos os exibidos ({n}) | N |
| `importBulkClient` | Client for the selected | Mandante para os selecionados | N |
| `importBulkSet` | Set for selected ({n}) | Aplicar aos selecionados ({n}) | N |
| `importRouter` | Through SAProuter | Via SAProuter | N |
| `importRouterHint` | SAP Logon reaches this system through a SAProuter. The web address may be another one: if the test fails, ask your Basis team for it. | O SAP Logon chega a este sistema por um SAProuter. O endereço web pode ser outro: se o teste falhar, peça-o à equipe de Basis. | N |
| `importNoUrl` | Address missing | Endereço ausente | N |
| `importNoUrlHint` | SAP Logon uses a logon group here, so the server is unknown. Type the HTTPS address of the system. | Aqui o SAP Logon usa um grupo de logon, então o servidor é desconhecido. Digite o endereço HTTPS do sistema. | N |
| `importAdded` | Already in your list | Já está na sua lista | N |
| `importIdle` | Nothing is imported until you choose systems and confirm. | Nada é importado até você escolher os sistemas e confirmar. | N |
| `importSummary` | Selected: {n}. | Selecionados: {n}. | N |
| `importMissing` | Address missing: {n}. | Endereço ausente: {n}. | N |
| `importFix` | Fix the marked fields first. | Corrija primeiro os campos marcados. | N |
| `importGo` | Import selected ({n}) | Importar selecionados ({n}) | N |
| `importRunning` | Importing {n} of {m}… | Importando {n} de {m}… | N |
| `importProgress` | Import progress | Progresso da importação | N |
| `importWaiting` | Waiting | Aguardando | N |
| `importSaving` | Importing… | Importando… | N |
| `importOk` | Imported | Importado | N |
| `importFail` | Not imported | Não importado | N |
| `importDoneAll` | {n} of {m} imported. The addresses are guesses: test each connection. | {n} de {m} importados. Os endereços são palpites: teste cada conexão. | N |
| `importDoneSome` | {n} of {m} imported. The reason for each failure is on its row: fix it and import again, or leave it. | {n} de {m} importados. O motivo de cada falha está na linha: corrija e importe de novo, ou deixe como está. | N |
| `importTest` | Test the imported ({n}) | Testar os importados ({n}) | N |
| `importBack` | Back to systems | Voltar aos sistemas | N |
| `importNoFileTitle` | No SAP Logon file found | Nenhum arquivo do SAP Logon encontrado | N |
| `importNoFile` | SAP GUI keeps its list of systems in the file below. The console looked there and found nothing. If SAP GUI is not installed on this computer, add your systems by hand. | O SAP GUI guarda a lista de sistemas no arquivo abaixo. O console procurou ali e não encontrou nada. Se o SAP GUI não está instalado neste computador, adicione os sistemas à mão. | N |
| `importLookAgain` | Look again | Procurar de novo | N |
| `importNoSystemsTitle` | No systems in SAP Logon | Nenhum sistema no SAP Logon | N |
| `importNoSystems` | The file was read, but it lists no system. | O arquivo foi lido, mas não lista nenhum sistema. | N |
| `importNoMatch` | No system matches “{q}”. | Nenhum sistema corresponde a “{q}”. | N |
| `importClearSearch` | Clear the search | Limpar a busca | N |
| `importNoneNew` | Every system in SAP Logon is already in your list. | Todos os sistemas do SAP Logon já estão na sua lista. | N |
| `importNoneSelected` | Nothing selected yet. | Nada selecionado ainda. | N |
| `logonPathWin` | %APPDATA%\SAP\Common\SAPUILandscape.xml | (same) | N |
| `logonPathMac` | ~/Library/Preferences/SAP/SAPGUILandscape.xml | (same) | N |
| `logonPathLinux` | ~/.SAPGUI/SAPGUILandscape.xml | (same) | N |

In the TypeScript source the Windows path needs doubled backslashes: `'%APPDATA%\\SAP\\Common\\SAPUILandscape.xml'`.

### 10.5 Logs

| Key | en | pt-BR | |
| --- | --- | --- | --- |
| `logsTitle` | Logs | Registros | N |
| `refresh` | Refresh | Atualizar | N |
| `logsKind` | Log | Registro | N |
| `logsAudit` | Audit | Auditoria | N |
| `logsTrace` | Trace | Rastreamento | N |
| `logsAuditSub` | Every tool the agent called, and how it ended. | Cada ferramenta que o agente chamou, e como terminou. | N |
| `logsTraceSub` | Every HTTP request the server sent to SAP, and the answer. | Cada requisição HTTP que o servidor enviou ao SAP, e a resposta. | N |
| `logsProblems` | Problems | Problemas | N |
| `logsAll` | All | Tudo | N |
| `logsSystem` | System | Sistema | N |
| `logsAllSystems` | All systems | Todos os sistemas | N |
| `logsPeriod` | Period | Período | N |
| `logsHour` | Last hour | Última hora | N |
| `logsDay` | Last 24 hours | Últimas 24 horas | N |
| `logsWeek` | Last 7 days | Últimos 7 dias | N |
| `logsEver` | Everything | Todo o período | N |
| `logsToolLabel` | Tool name | Nome da ferramenta | N |
| `logsToolPh` | Tool name, for example setObjectSource… | Nome da ferramenta, por exemplo setObjectSource… | N |
| `logsUriLabel` | Part of the path | Parte do caminho | N |
| `logsUriPh` | Part of the path, for example /oo/classes… | Parte do caminho, por exemplo /oo/classes… | N |
| `colWhen` | When | Quando | N |
| `colTool` | Tool | Ferramenta | N |
| `colRequest` | Request | Requisição | N |
| `colResult` | Result | Resultado | N |
| `colStatus` | Status | Status | N |
| `colTook` | Took | Duração | N |
| `outOk` | OK | OK | N |
| `outError` | Error | Erro | N |
| `outDenied` | Refused by policy | Recusado pela política | N |
| `outUnavailable` | Not available | Indisponível | N |
| `outNoAnswer` | No answer | Sem resposta | N |
| `detMessage` | Message | Mensagem | N |
| `detErrorKind` | Error kind | Tipo de erro | N |
| `detGate` | Policy rule | Regra da política | N |
| `detRetried` | Retried | Repetido | N |
| `detArgs` | Arguments | Argumentos | N |
| `detReqHeaders` | Request headers | Cabeçalhos da requisição | N |
| `detResHeaders` | Response headers | Cabeçalhos da resposta | N |
| `detNone` | No details were recorded for this entry. | Nenhum detalhe foi gravado para esta entrada. | N |
| `logsShowing` | Entries shown: {n}. | Entradas exibidas: {n}. | N |
| `logsMore` | These are the newest {n} that match. There are more. | Estas são as {n} mais recentes que correspondem. Há mais. | N |
| `logsShowMore` | Show more | Mostrar mais | N |
| `logsMax` | These are the newest {n}. Narrow the filters to see older entries. | Estas são as {n} mais recentes. Restrinja os filtros para ver entradas mais antigas. | N |
| `logsTruncated` | The file is large ({size}): only its newest 5 MB were read, so older entries are not shown. | O arquivo é grande ({size}): só os 5 MB mais recentes foram lidos, então entradas mais antigas não aparecem. | N |
| `logsSkipped` | Damaged lines skipped: {n}. | Linhas danificadas ignoradas: {n}. | N |
| `logsLoading` | Reading the log… | Lendo o registro… | N |
| `logsOffAuditTitle` | No audit log yet | Ainda não há registro de auditoria | N |
| `logsOffAudit` | The server writes this log by itself, so the file appears with the agent’s first call. If it never appears, the log was turned off or moved with the environment variable MCP_AUDIT_FILE in your MCP server configuration. The console looks for it here: | O servidor grava este registro sozinho, então o arquivo aparece na primeira chamada do agente. Se ele nunca aparecer, o registro foi desligado ou movido pela variável de ambiente MCP_AUDIT_FILE na configuração do servidor MCP. O console o procura aqui: | N |
| `logsOffTraceTitle` | The trace log is off | O registro de rastreamento está desligado | N |
| `logsOffTrace` | The server records its requests to SAP only when you turn this log on. To turn it on, set the environment variable MCP_ADT_TRACE_FILE to the path below in your MCP server configuration, then restart the server. | O servidor só grava as requisições ao SAP quando você liga este registro. Para ligar, defina a variável de ambiente MCP_ADT_TRACE_FILE com o caminho abaixo na configuração do servidor MCP e reinicie o servidor. | N |
| `logsNoProblemsTitle` | No problems found | Nenhum problema encontrado | N |
| `logsNoProblems` | Nothing failed with these filters. You can show everything, or look further back. | Nada falhou com estes filtros. Você pode mostrar tudo ou olhar mais para trás. | N |
| `logsShowAll` | Show all | Mostrar tudo | N |
| `logsLookBack` | Look at the last 7 days | Ver os últimos 7 dias | N |
| `logsNoneTitle` | Nothing matches | Nada corresponde | N |
| `logsNone` | No entry matches these filters. | Nenhuma entrada corresponde a estes filtros. | N |
| `logsReset` | Reset the filters | Limpar os filtros | N |
| `logsEmptyTitle` | The log is empty | O registro está vazio | N |
| `logsEmpty` | Nothing was recorded yet. | Nada foi gravado ainda. | N |
| `logsFooter` | Logs stay on this computer. Nothing leaves it unless you export a file and send it yourself. | Os registros ficam neste computador. Nada sai dele, a não ser que você exporte um arquivo e o envie. | N |
| `updatedAt` | Updated {time} | Atualizado às {time} | N |
| `exportOpen` | Export for support | Exportar para o suporte | N |
| `exportText` | Downloads a file with the entries that match the filters below (at most 5,000), to send to whoever is helping you. | Baixa um arquivo com as entradas que correspondem aos filtros abaixo (no máximo 5.000), para enviar a quem está ajudando você. | N |
| `exportIncluded` | Included | Incluído | N |
| `exportIncludedText` | Time, system name, tool or request path, result, duration, error kind and error text. | Horário, nome do sistema, ferramenta ou caminho da requisição, resultado, duração, tipo e texto do erro. | N |
| `exportRemoved` | Removed | Removido | N |
| `exportRemovedText` | Tool arguments and source code, headers, query strings, passwords and tokens, SAP user names and host names. | Argumentos das ferramentas e código-fonte, cabeçalhos, parâmetros da URL, senhas e tokens, nomes de usuário SAP e nomes de servidor. | N |
| `exportCaution` | Read the file before you send it: error texts can still name objects of your system. | Leia o arquivo antes de enviar: os textos de erro ainda podem citar objetos do seu sistema. | N |
| `exportGo` | Download the file | Baixar o arquivo | N |
| `exportNothing` | Nothing matches these filters, so there is nothing to export. | Nada corresponde a estes filtros, então não há o que exportar. | N |
| `exportDone` | Downloaded {name}. | Arquivo {name} baixado. | N |
| `clearOpen` | Clear log | Limpar registro | N |
| `clearAuditAsk` | Clear the audit log? | Limpar o registro de auditoria? | N |
| `clearTraceAsk` | Clear the trace log? | Limpar o registro de rastreamento? | N |
| `clearNote` | Every entry is deleted from {file}. This cannot be undone. Export first if support may need it. | Todas as entradas são excluídas de {file}. Não dá para desfazer. Exporte antes, se o suporte puder precisar. | N |
| `clearAuditGo` | Clear the audit log | Limpar o registro de auditoria | N |
| `clearTraceGo` | Clear the trace log | Limpar o registro de rastreamento | N |
| `clearDone` | Log cleared. | Registro limpo. | N |
| `clearLocked` | Clearing is locked. The agent opened this window, and it cannot erase the record of its own actions. To clear a log, open the console yourself: run npx abap-adt-mcp ui. | A limpeza está bloqueada. Foi o agente que abriu esta janela, e ele não pode apagar o registro das próprias ações. Para limpar um registro, abra o console você mesmo: execute npx abap-adt-mcp ui. | N |

Server messages (test details, save errors, log messages) are shown as the server sends them, in English. Translating them is out of scope.

## 11. Accessibility checklist

Structure
- [ ] `<html lang>` follows the chosen language; `document.title` is `title`.
- [ ] One `h1` per screen; `h2` only inside it (form title, empty state title, panel title). No skipped level.
- [ ] A skip link (`skip`) is the first focusable element and jumps to `main`.
- [ ] Landmarks: `header`, `nav` with `aria-label`, `main`, `footer`.
- [ ] Lists of systems, proposals and log entries are `ul` / `li`. The first-run steps are an `ol`. Details are `dl`.

Names and labels
- [ ] Every input has a visible `<label for>`, or a `.sr` label inside its wrapping `<label>` (search fields), or an `aria-label` (selects, the bulk client input has a visible label).
- [ ] Row buttons carry the system name in `aria-label`.
- [ ] Every icon has `aria-hidden="true"`; no information is carried by an icon alone. Every state also has words.
- [ ] Segmented controls and tabs are `role="group"` with an `aria-label`; their buttons use `aria-pressed`.
- [ ] Expanders use `aria-expanded` (log rows, the Export button).
- [ ] Hints and errors are tied to their input with `aria-describedby`; invalid inputs have `aria-invalid="true"`.
- [ ] The disabled policy checkbox and the missing Clear button each have a visible sentence that says why.

Keyboard and focus
- [ ] Everything works with Tab, Shift+Tab, Enter and Space. No keyboard trap. Tab order follows the visual order.
- [ ] Visible focus ring on every interactive element (2px `--focus`, 3:1 or more on every background).
- [ ] Focus moves on purpose: to `h1` on a screen change; to the first field (or the form title on touch) when a form opens; back to the control that opened a form, a confirmation or a panel when it closes; to Cancel when a destructive confirmation opens; to the first invalid field on a failed submit; to the banner text when an import ends.
- [ ] Escape closes the open form, confirmation or panel.
- [ ] A control that becomes busy keeps focus (`aria-disabled`, not `disabled`).
- [ ] Sticky bars never hide the focused element (`scroll-padding` on `html`).

Live regions
- [ ] The status bar message has `role="status"`. Test results are in an `aria-live="polite"` region. Error banners and the form's save error have `role="alert"`. Loading lines have `role="status"`.
- [ ] A message is written to a live region only when it changes.

Seeing
- [ ] Text contrast 4.5:1 or more, boundaries of inputs and checkboxes 3:1 or more, in both themes (section 2.1).
- [ ] Colour is never the only signal: each lamp differs in shape and has a word next to it.
- [ ] Light and dark follow `prefers-color-scheme`; `color-scheme: light dark`; two `theme-color` metas (`#f2f4f7`, `#111111`).
- [ ] The page works at 200% zoom and at 375px wide without horizontal scrolling. Zoom is never disabled.
- [ ] `prefers-reduced-motion: reduce` removes every animation and transition.
- [ ] Touch targets are 44px tall at 600px and below.

Content
- [ ] Data from files and from the server is inserted with `textContent` or `createTextNode` only.
- [ ] Names, addresses, paths, tool names and the brand have `translate="no"`.
- [ ] Dates, times and numbers use `Intl` with the chosen language.
- [ ] Long names, addresses, paths and messages wrap (`overflow-wrap: anywhere`); flex and grid children that hold them have `min-width: 0`.

## 12. Hard constraints for the implementer

1. **No external request.** The CSP is `default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'`. No web font, no CDN, no remote image, no `data:` image (blocked by `default-src`). System font stacks and the inline sprite only.
2. **The page test must keep passing.** `src/console/__tests__/page.test.ts` fails on any `http` or `https` address with its two slashes anywhere in `PAGE_HTML`, except inside `placeholder="..."` or `placeholder: '...'`. So: no `xmlns` on SVG, no `createElementNS` with a namespace string, no such address inside a message. Every address placeholder is written exactly as `placeholder: 'https://my-sap-host:44300'` (the form and the import rows). The example shown after `errUrl` is built in script as `'https:' + '//my-sap-host:44300'`.
3. **Data only through `textContent` or `createTextNode`.** No `innerHTML`, `insertAdjacentHTML`, `outerHTML` or `document.write`, not even for static strings. Build nodes with the existing `$()` helper and `icon()`.
4. **Token handling stays.** Read `token` from `location.hash`, fall back to `sessionStorage` (`adtConsoleToken`), store it there, and send it in `X-Console-Token` on every request. Clear the fragment with `history.replaceState(null, '', location.pathname)` only when the fragment held the token (`location.hash.includes('token=')`), so a reload keeps the current screen.
5. **API calls stay exactly as they are.** `GET /api/state`; `PUT /api/systems/<name>` with `{ version, entry, create, renameFrom }`; `DELETE /api/systems/<name>?version=`; `POST /api/systems/<name>/test`. New read and write calls, already on the server: `GET /api/saplogon`; `GET /api/logs?kind=&destination=&tool=&problems=1&since=&limit=`; `GET /api/logs/export?kind=&...`; `DELETE /api/logs?kind=`. Do not touch `src/console/server.ts`, `src/index.ts`, `src/lib/*` or any other file than `src/console/page.ts`, `src/console/i18n.ts` and `src/console/__tests__/page.test.ts`.
6. **One TypeScript file that exports a string.** `page.ts` exports `PAGE_HTML`. No dependency, no build step, no framework, no second asset file. The CSS and the script are template literals: they must not contain a backtick, the sequence `${`, or a backslash (use `String.fromCharCode(92)` if a backslash is ever needed in script).
7. **Messages are embedded safely.** Keep `JSON.stringify(MESSAGES)` in the page (tested). Insert it with a function replacement, `SCRIPT.replace('__MESSAGES__', () => JSON.stringify(MESSAGES))`, so a `$` in a message can never be read as a replacement pattern.
8. **en and pt-BR have identical key sets** (tested). pt-BR is Brazilian Portuguese: arquivo, salvar, conexão, padrão, excluir, mandante, registro. No em dash in any message (tested).
9. **Routes.** `#/systems` (and the empty hash), `#/import`, `#/logs`, `#/logs/trace`. Navigation uses real `<a href>`; a `hashchange` listener renders the screen.
10. **No native dialogs.** No `alert`, `confirm` or `prompt`.
11. **Never use the real `~/.abap-adt-mcp` files or the real SAP Logon file while developing.** Start the console with the demo script of section 14, which passes scratch files for all three.

## 13. Open points for the owner

These are decided in this document so that implementation can start. Each one can be changed in one place.

1. **Path of the SAP Logon file in the "not found" state.** `GET /api/saplogon` returns the files it read, not the paths it looked at. The design shows the default path for the user's operating system from fixed texts (`logonPath*`). It would be more exact if the endpoint also returned the paths it tried; that is a server change, outside this design.
2. **"Mandante" for client in pt-BR.** The current text says "Client". SAP GUI in Portuguese says "Mandante", so the design uses it.
3. **Logs open on "Problems, last 24 hours".** It answers "what failed" at once, but a user may meet an empty list first; the empty state then offers "Show all" and "Look at the last 7 days".
4. **Testing after an import is a button, not automatic,** because it contacts every imported system.
5. **A proposal counts as "already in your list" when its address is in the file,** not only when its proposed name is taken (`exists`). A name that is taken by a different system can still be imported after renaming.
6. **Sentence case** for titles and buttons, against the Title Case rule of the Vercel guidelines.
7. **The language choice is not remembered between starts.** The port, and so the origin, changes at each start, so browser storage cannot keep it.
8. **`docs/CONSOLE.md` (three languages) is not updated here.** It will need the import and the logs once they ship.

## 14. Implementation brief

Rules for every task: work only in `src/console/page.ts`, `src/console/i18n.ts` and `src/console/__tests__/page.test.ts`. After each task run `npx jest src/console` and `npx tsc -p tsconfig.json --noEmit`; both must pass. Then `npm run build`, start the demo script, and compare the named states with the mockup at 900x650, at 375 wide, in dark mode and in pt-BR. Commit each task on its own.

Demo script (write it in a scratch folder outside the repository; replace `<worktree>` and `<scratch>`):

```js
const fs = require('fs');
const { startConsole } = require('<worktree>/dist/console/server.js');
const dir = '<scratch>';
const file = dir + '/systems.json';
fs.writeFileSync(file, JSON.stringify({
  ECC: { url: 'https://ecc.example:44300', authType: 'basic', user: 'DEV', password: '${env:ECC_PW}' },
  S4D: { url: 'https://s4d.example:44300', client: '100', default: true },
  BWP: { url: 'https://bwp.example:44320', client: '200', policy: { readOnly: true } },
}), { mode: 0o600 });
const now = Date.now();
const iso = (minutesAgo) => new Date(now - minutesAgo * 60000).toISOString();
fs.writeFileSync(dir + '/audit.jsonl', [
  { ts: iso(30), tool: 'getObjectSource', destination: 'S4D', outcome: 'ok', durationMs: 312 },
  { ts: iso(20), tool: 'debuggerListen', destination: 'BWP', outcome: 'unavailable', durationMs: 1, message: 'The debugger toolset is not available on this system' },
  { ts: iso(10), tool: 'runQuery', destination: 'ECC', outcome: 'denied', durationMs: 2, gate: 'dataAccess', message: 'Reading table data is closed on this system by policy' },
  { ts: iso(5), tool: 'setObjectSource', destination: 'S4D', outcome: 'error', durationMs: 1840, errorKind: 'lock', retried: false, message: 'Object ZCL_ORDER_API is locked in request S4DK900123', args: { objectUrl: '/sap/bc/adt/oo/classes/zcl_order_api', activate: true } },
].map((e) => JSON.stringify(e)).join('\n') + '\n');
fs.writeFileSync(dir + '/trace.jsonl', [
  { ts: iso(6), destination: 'S4D', method: 'GET', uri: '/sap/bc/adt/oo/classes/zcl_order_api/source/main', status: 200, durationMs: 298, requestHeaders: { accept: 'text/plain' }, responseHeaders: { 'content-type': 'text/plain' } },
  { ts: iso(5), destination: 'S4D', method: 'POST', uri: '/sap/bc/adt/oo/classes/zcl_order_api?_action=LOCK', status: 403, durationMs: 1210, error: 'Object ZCL_ORDER_API is locked', requestHeaders: {}, responseHeaders: {} },
].map((e) => JSON.stringify(e)).join('\n') + '\n');
startConsole({
  systemsFile: file,
  policyEditable: true,            // run once more with false to see the locked states
  env: { SAP_SYSTEMS_FILE: file },
  sapLogonFiles: ['<worktree>/src/lib/__tests__/fixtures/SAPUILandscape.xml'],
  logFiles: { audit: dir + '/audit.jsonl', trace: dir + '/trace.jsonl' },
}).then((h) => fs.writeFileSync(dir + '/url.txt', h.url));
setInterval(() => {}, 1 << 30);
```

Run it in the background, read the address from `url.txt`, open it. To see "no SAP Logon file", pass `sapLogonFiles: [dir + '/missing.xml']`. To see the "no file" states of the logs, point `logFiles` at files that do not exist. To see the first run, write `{}` to the systems file. Stop the process when done.

### Task 1: texts

- Files: `src/console/i18n.ts`, `src/console/__tests__/page.test.ts`.
- Change: replace both language objects with the keys and texts of section 10 (remove the five keys listed there). Add one test: no message contains `$` or `<`.
- Verify: `npx jest src/console/__tests__/page.test.ts` (same keys, no em dash, the new test). The page still shows raw keys for texts it used under removed names until task 2; that is expected within this task.

### Task 2: skeleton, stylesheet, icons, routes

- File: `src/console/page.ts`.
- Change:
  - Replace the `CSS` constant with the mockup's block, verbatim.
  - Replace the static skeleton: `<head>` gains the two `theme-color` metas; `<body>` holds the sprite (section 9), the hidden icon prototype `#icp`, the skip link, `header.bar` (brand, `nav.nav` with three links, `.select` with `select#lang` and its chevron), `<main id="m">`, `<footer class="status" id="f">`.
  - Add `icon()`, `tf(key, vars)` (placeholder replacement with `split` and `join`), the route reader (`location.hash` to `systems`, `import`, `logs`, and the log kind), the `hashchange` listener, and a `render()` that sets `lang`, `document.title`, the nav texts and `aria-current`, the language select label, then calls the renderer of the current screen and moves focus to `h1` when the route changed.
  - Token rule of section 12 item 4. A 401 from any request sets a flag that renders the token screen (section 5.7).
  - Messages are inserted with the function replacement of section 12 item 7.
- Verify: tests pass; no request leaves `127.0.0.1` (network panel); the three nav links switch the heading and mark the current item; a reload on `#/logs` stays on Logs; language switch translates the bar. States: `sys-token`.

### Task 3: systems list and connection test

- File: `src/console/page.ts`.
- Change: title block (section 5.1), rows (5.2) with lamps, chips, sign-in labels, the "edit by hand" note with the file's base name, row buttons with `aria-label` and `data-k` keys (`add`, `test-<i>`, `edit-<i>`, `del-<i>`) for focus return, the results map and the function that paints one row's lamp, button and result. The status bar shows `applies`.
- Verify states: `sys-list` (run Test on ECC and on S4D; the demo hosts do not exist, so a failing test shows the red lamp and "No connection"), 375px, dark, pt-BR. Keyboard: Tab reaches every button; the Test button keeps focus while testing.

### Task 4: system form

- File: `src/console/page.ts`.
- Change: the form of section 5.4: layout, labels, hints, the draft kept on `input`, validation with inline errors, the save error slot, the busy Save button, the locked policy note, focus on open, Escape and Cancel, the flash on the saved row, `savedNote` in the status bar. The `PUT` body is unchanged.
- Verify states: `sys-add` (submit with a bad address, then a bad client), `sys-edit` (start the demo with `policyEditable: false`; rename S4D to ECC to get the server error in the slot). Switch language with the form open: typed values stay. Edit, save, check the row flashes and the file changed.

### Task 5: delete confirmation, banners, first run

- File: `src/console/page.ts`.
- Change: inline confirmation (5.3) with `deletedNote`; banners (4.3, 5.5) for the environment source, invalid JSON, conflict and other errors, with Reload or Try again; the first-run frame (5.6) and its two actions; the read-only empty frame.
- Verify states: `sys-confirm` (Escape, Cancel, confirm), `sys-empty` (systems file `{}`), `sys-banners` one by one: start with `env: { SAP_SYSTEMS: '{}', SAP_SYSTEMS_FILE: file }` for the neutral banner; write `{` into the file and reload for the JSON banner; edit the file by hand then delete a system for the conflict banner.

### Task 6: import, reading and choosing

- File: `src/console/page.ts`.
- Change: section 6.1 to 6.5 and 6.7: fetch `GET /api/saplogon`, the model, the title block, the toolbar (search, filter with counts, select all shown, bulk client), rows with their not-selected, selected, invalid and already-added states, the status bar summary and the Import button with validation only (the run comes in task 7). Loading, error, no file, no systems, no match, nothing new, nothing selected.
- Verify states: `imp-list`, `imp-nofile`. With the fixture: search narrows the rows without losing focus in the field; select all shown; set a client for the selected; a row without an address blocks the import and gets focus. 375px: the toolbar does not stick and nothing overflows.

### Task 7: import, running and result

- File: `src/console/page.ts`.
- Change: section 6.6: the sequential `PUT` loop with the version taken from each response, the 409, 401, 422 and network rules, row states while running, the progress bar, the result banners, `importTest` (go to Systems and test the imported systems four at a time), `importBack`.
- Verify states: `imp-run` (it passes quickly; check the final state), `imp-done`: import two rows whose names you set to the same value as an existing system to get a failure on each, then rename one and import again. Check the systems file holds the imported entries and nothing else changed.

### Task 8: logs, reading

- File: `src/console/page.ts`.
- Change: section 7.1 to 7.4, 7.6 and 7.7: tabs bound to the two routes, the filter row, the fetch with `limit` steps, rows for the audit and the trace, expandable details, the foot of the card, the truncated and skipped lines, Refresh with the kept rows, every empty state, `updatedAt`.
- Verify states: `logs-audit` (Problems shows three entries, All shows four; open the error entry), `logs-trace`, `logs-states` (files that do not exist, for both tabs; a filter with no match; Problems on a clean log). 375px: two-line entries, no header row.

### Task 9: logs, export and clear

- File: `src/console/page.ts`.
- Change: section 7.5: the export panel and the download through a `Blob`, the clear confirmation and the `DELETE`, the locked note when `policyEditable` is false, `exportDone` and `clearDone` in the status bar.
- Verify states: `logs-panels`. Download the file and open it: it has no `args` and no headers. Clear the trace: the list becomes the empty state and the file is empty. With `policyEditable: false`: no Clear button, the locked note shows.

### Task 10: final pass

- Files: none new.
- Change: fix what the checks below find.
- Verify: `npx jest src/console`, `npx tsc -p tsconfig.json --noEmit`, `npm run build`. Walk the checklist of section 11 with the keyboard only. Compare every state of the mockup's picker in light and dark, en and pt-BR, at 900x650 and at 375 wide. Confirm in the network panel that only `127.0.0.1` is contacted. Confirm the console shows no error and no CSP violation. Stop the demo process.
