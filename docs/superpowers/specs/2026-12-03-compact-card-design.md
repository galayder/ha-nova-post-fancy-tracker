# Compact parcel card — design

## Intent

The first test user said the card works and looks good but is not practical:
a door per parcel is too big for a shared dashboard, so it only suits a tab of
its own, and at that point he would open the Nova Poshta app instead. What he
would use is one small card that says there is a parcel, who it is from or
for and where it is going, stays one small card however many parcels there
are, and shows the rest only when tapped.

This adds that card. The existing big card stays as it is, and becomes what
the small card opens.

## Goals

- A second card type, `custom:nova-poshta-compact-card`, listed in the card
  picker as "Nova Post Fancy Tracker (compact)".
- It shows one parcel and the total number of parcels, at a fixed small
  height.
- Tapping it opens a popup over the dashboard holding the full tracker:
  the Incoming / Outgoing tabs and the animated doors, as the big card has
  them.
- The small card is drawn in Rive, in the big card's graphite locker look
  (the user's choice).

## Non-goals

- No change to the big card (`custom:nova-poshta-card`), its scene or its
  behaviour, beyond sharing code with the new one.
- No change to the integration (Python), its sensors, or the data fetched.
- No notifications, no actions on a parcel, no links to the Nova Poshta app.

## Anti-goals

- A small card that grows as parcels arrive.
- A detail view that is plain text: the animated doors are what the tester
  called beautiful, and they are what the popup is for.
- Any regression of the big card.

## Constraints

- Phones never leave `api.py` / `parcels.py`; the API key is never printed.
- The demo card and the `ParcelDemo` artboard stay uncommitted and are never
  published or pushed.
- Rive: iterate with local verify / inspect / headless renders; publish
  (`npm run rive:build`) only when shipping. Pushes and publishes share a
  monthly allowance of 50.
- Commit and push only when the user asks.
- One `.riv` file serves both cards (`nova-poshta-tracker.riv`).
- Web runtime `@rive-app/webgl2` 2.55.1.

## Approaches

Decisions put to the user, in order:

**What a tap does.** (A) the card unfolds in place, growing while open; (B) a
popup over the dashboard, the card never changing size. The user chose **B**.

**How the small card is drawn.** (1) plain Home Assistant markup following
the theme, Rive only in the popup; (2) drawn in Rive on a new artboard,
matching the big card exactly, at the cost of a canvas always running and a
fixed look; (3) plain card and plain-text popup, dropped because it discards
the animation. The user chose **2**.

**What the small card lists and what the popup holds.** I proposed a row per
parcel in one merged list with a single door in the popup. The user changed
both: the small card shows **one parcel and the total**, and the popup keeps
**the tabs** — it is the full tracker.

## The small card

```
┌────────────────────────────────────────────┐
│ [⬥]  ROZETKA · НАВУШНИКИ   Ready for pickup│   64 high
│      Поштомат №3214 · до 05.12   3 parcels │
└────────────────────────────────────────────┘
```

Decided with the user: one parcel, the total number of parcels, Rive, a tap
opens the popup.

My calls:

- **Which parcel.** The one the big card would put first: the first incoming
  parcel in its existing order (waiting for pickup first); with no incoming
  parcels, the first outgoing one.
- **What it says.** Left, the white mark in a red cell, as in the big card's
  tab bar. Line one: the title the door uses (sender or recipient ·
  contents, upper-cased) and, right-aligned, a short status. Line two: where
  and when (the door's `etaLabel`, unchanged) and, right-aligned, the total
  ("3 parcels", translated, counting incoming and outgoing together as
  listed). Along the bottom edge a 2 px hairline, red up to the parcel's
  `progress`, as a small echo of the track.
- **Short status.** A new translated label per stage rather than Nova
  Poshta's sentence (which is on the door in the popup): Created, In transit,
  With courier (status code 101), Ready for pickup, Delivered, Needs
  attention, in English and Ukrainian in `src/strings.ts`. The status and the
  total are never cut; the title and line two give way with an ellipsis.
  Needs attention is shown in red.
- **Fixed height**, 64 px, whatever the number of parcels.
- **Nothing to show.** The message in place of the parcel: "No parcels on
  the way" when incoming and outgoing are both empty (total not shown), the
  unreachable warning, or the preview text before an account is connected.
  The card still opens the popup when there are no parcels or Nova Poshta is
  unreachable (the popup has the refresh button); it does not before an
  account is connected.
- **Entrance.** The card fades in and rises when first drawn. A change of
  the shown parcel simply swaps the text.
- **Tap target.** The whole card. It is also focusable and opens on Enter or
  Space, with an accessible label carrying the same text, so it is reachable
  without a pointer.
- **Config:** `entity` (one account instead of all), `name` (a title above
  the card), and `max_parcels`, which is handed to the tracker in the popup.
  The same visual editor as the big card.

## The popup

- A native `<dialog>` in the card's shadow root, opened with `showModal()`:
  it sits in the browser's top layer over the dashboard and closes on Escape,
  on a click outside it, and on its close button. No Home Assistant
  internals.
- It holds the big card itself — the same element, given the same `hass` and
  the small card's `entity` and `max_parcels` — so it has the tabs, the
  scrolling doors and the footer with the refresh button, and follows data
  updates while open. Width: the smaller of 420 px and the viewport less
  32 px.
- It opens on the tab of the parcel the small card shows, which is that
  tab's first door.
- The dialog has no chrome of its own: a transparent box over a backdrop
  dimmed to 60 % black. The close button is a small round "×" just above the
  tracker's top right corner, outside it.
- The tracker inside is created when the popup opens and removed when it
  closes, so an idle dashboard runs one small canvas a card.

## The scene

Added to `rives/source/nova-poshta-tracker/nova-poshta-tracker.rml`:

- Artboard `ParcelBrief` (state machine `BriefSM`, view model
  `ParcelBriefVM`): the small card. As wide as the canvas, 64 high.
  `ParcelBriefVM`: `title`, `status`, `detail`, `total` (strings), `stage`,
  `progress`, `cornerRadius` (numbers).
- In the look of the big card: graphite gradient, kraft title, white status,
  grey detail and total, red accents, Roboto.

The big card's scene is not changed, except that the tab to open on can be
set by the host (it already owns `tab` in `ParcelCardVM`).

## The code

- `src/brief.ts`: `briefFor(list, hass)` → what the small card shows (the
  strings, stage, progress, which tab its parcel is on, whether it opens the
  popup). Pure; unit-tested.
- `src/brief-scene.ts`: the `ParcelBrief` artboard on a canvas, like
  `src/card-scene.ts`: feeds the view model.
- `src/nova-poshta-compact-card.ts`: the card element and its dialog. What it
  shares with the big card (finding the accounts' sensors, reading the parcel
  list, config validation) moves to a common base both extend.
- `src/nova-poshta-card.ts` / `src/card-scene.ts`: an optional starting tab.
- `src/index.ts`, `src/strings.ts`, `README.md`: registration, texts
  (English and Ukrainian, as today), documentation.

## Working tree and shipping

The working tree carries uncommitted work of two kinds:

- **Ships with this work:** the door's `Appear` layer and animation (a door
  fades in and rises when made) and its README sentence.
- **Never ships:** the demo — the `ParcelDemo` artboard and `ParcelDemoVM`
  (between `DEMO:BEGIN` / `DEMO:END` markers in the scene), `src/demo.ts`,
  `src/nova-poshta-demo-card.ts`, `tests/demo.test.ts`, the registration in
  `src/index.ts`, the `rive:demo` script, the README's demo parts. It must
  keep working locally after the shared base is cut.

Shipping, when the user asks for it, is the procedure already used: copy the
demo-carrying files to `.superpowers/demo-wip/`, strip the demo (regex on the
markers; the script line; the README parts; `src/index.ts` from `HEAD` plus
the new registration), verify, `npm run rive:build`, `npm run build`, run
both test suites, commit everything but the three demo files, push, restore
the copies. Never run `npm run build` and commit while the demo is in the
tree. The version becomes 0.6.0 (package.json, manifest, and the card URL in
`tests_py/test_init.py`).

## Risks to settle first

1. **The big card inside a `<dialog>`**: that its canvas sizes and draws
   correctly when created inside a dialog that has just opened. Checked first
   in a browser if one is available; otherwise flagged at handover.
2. **Setting `tab` from the host** before the scene's first frame, so the
   popup opens on the right tab without a visible slide. Fallback: accept the
   slide.

## Verification

- Unit tests (vitest) for `brief.ts`; the existing suites stay green.
- The scene verifies and inspects clean; headless renders of the small card:
  a parcel, each notice, long texts, a narrow card (250 px).
- Not verifiable here: the card in a browser or Home Assistant — the popup,
  touch, the tracker's scrolling inside the dialog. That is said plainly when
  the work is handed over.

## Left to the builder

Exact spacing, type sizes and colours within the look described; names of
private helpers; how the shared base is cut.
