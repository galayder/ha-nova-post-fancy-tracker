# The whole card in Rive, with Incoming and Outgoing tabs

Date: 2026-12-02. Status: awaiting approval.

## Intent

The owner wants to work on the card's look in the Rive CLI previewer
(`rive rives/source/nova-poshta-tracker`), with sample parcels, without Home
Assistant or a Nova Poshta key. He also wants the card split into two tabs:
parcels coming to the account and parcels the account sent.

Today the Rive file holds one door. The card stacks doors in HTML, one canvas
and one Rive instance each, so the previewer can show a single door and
nothing of the card.

## Goals

- The previewer shows the card as it ships: two tabs, a list of doors under
  the selected one, and clicking a tab switches the list.
- The file carries sample parcels for both tabs, covering every stage
  (created, in transit, arrived, delivered, issue) and the empty door.
- Home Assistant shows the same artboard and only supplies data.
- Outgoing parcels are real data from the account, not only samples.

## Non-goals

- A demo account or a fake Nova Poshta server. The sample data lives in the
  Rive file.
- Moving the card's title, the "+N more" note or the footer (last update time,
  refresh button) into Rive. They stay HTML.
- Scrolling inside the card, tracking by number, notifications.

## Anti-goals

- Tabs or doors that exist twice (once for the previewer, once for Home
  Assistant) and can drift apart.
- Publishing the `.riv` while iterating. Work is checked with `--verify`,
  `--screenshot`, `--commands` and the previewer; `npm run rive:build` runs
  once, when the look is settled.

## Approaches

1. **The whole card is one Rive artboard on one canvas (chosen by the owner).**
   Tabs and the list are in the file; Home Assistant fills two lists. The
   preview is what ships. Costs a rework of the card code.
2. **A preview-only card artboard.** The file gets tabs and sample parcels for
   the previewer; Home Assistant keeps HTML tabs and a canvas per door. Less
   work, but the tabs are built twice.
3. **Fake data outside Rive** (demo account, fake server, browser page).
   Dropped: the owner wants the Rive previewer.

## Design

### The Rive file

- A new main artboard, `ParcelCard`, 400 wide: a tab bar, then the doors of
  the selected tab in a column with a 6-unit seam between them. `rive.yaml`'s
  `main` points at it.
- Its view model, `ParcelCardVM`:
  - `incoming`, `outgoing`: lists of `ParcelTrackerVM` items;
  - `tab`: number, 0 incoming, 1 outgoing. A click on a tab writes it inside
    the file, so switching works in the previewer; the host reads it;
  - `incomingLabel`, `outgoingLabel`: the tab texts. The host localises them
    and appends the count ("Incoming · 3").
- `ParcelTracker` (the door) becomes a component repeated by the lists. Its
  view model keeps its properties, including `cornerRadius`. Its root layout
  box becomes fixed on both axes, as rows of a list require.
- Sample data: named `ParcelTrackerVM` instances, about four incoming and
  three outgoing, referenced by the default `ParcelCardVM` instance.
- An empty tab shows one idle door (stage 5) with the "no parcels" text, as
  the card does today. The host adds that item; the samples include one.
- How the selected list is shown and the other hidden, and how the tab bar is
  drawn, is the builder's to decide. It must look like part of the locker:
  graphite, white text, red for the selected tab.

### The card (TypeScript)

- One canvas and one Rive instance for the card, replacing a canvas per door.
  `src/tracker-row.ts` goes; its Rive handling moves into the card.
- Fit is `layout` with a scale factor of canvas width / 400, so the artboard
  is always 400 units wide. The canvas height is set from the selected tab:
  tab bar + rows × door height + seams, times the scale. It is recomputed when
  the width, the data or `tab` changes.
- Each update rebuilds the two lists from the sensors: one `ParcelTrackerVM`
  instance per parcel, keyed by number so a door keeps its animation when
  only its data changes.
- `max_parcels` caps the doors per tab. The "+N more" note counts the
  selected tab's remainder.
- An unreachable account shows the "can't reach Nova Poshta" door in both tabs.
- Strings for the two tab labels and the empty outgoing tab, English and
  Ukrainian.

### The integration (Python)

- Outgoing parcels are the account's own waybills (`getDocumentList`) that are
  not addressed to its own phone. That list is already read, first 5 pages
  only because of its rate limit; the same bound applies. Whether
  `getOutgoingDocumentsByPhone` exists and adds parcels sent without an own
  waybill is checked against the real API during the build; it is used only
  if it does.
- The sensor gets a second attribute, `outgoing`, with records of the same
  shape as `parcels` plus `Recipient` (the recipient's name or company).
  `parcels` and the sensor's state (incoming parcels not yet delivered) are
  unchanged, so nothing that reads them today breaks.
- Privacy: until now no recipient data left `parcels.py`. For outgoing parcels
  the recipient's name does, because the door has to say where the parcel is
  going. Phones still never do.
- An outgoing door's title is "recipient · contents". Stages, track and status
  lines are the same as for incoming. Delivered ones stay 24 hours.

## Order of work

1. The Rive file, checked in the previewer. The owner looks at it before
   anything else is built.
2. The card code on top of it; deploy to the test instance.
3. Outgoing parcels in the integration; tests; version 0.4.0.

## Calls made by the builder so far (not the owner's decisions)

- Title, footer and "+N more" stay HTML.
- Counts shown in the tab labels.
- A separate `outgoing` attribute rather than a `Direction` field in `parcels`.
- The recipient's name is exposed for outgoing parcels.
- Tab switching happens inside Rive; the host only reads `tab`.

## Left to the builder

- The tab bar's drawing and the mechanics of hiding the unselected list.
- How list items are reused between updates.
- Exact sample parcels.

## Amendment, 2026-12-02: fluid layout and a picture per status

Asked for by the owner after seeing the first version in the editor. It
replaces what the Design section says about a 400-unit artboard and a scale
factor, and about the stages.

- Nothing is a fixed width. The scene is laid out in CSS pixels (scale factor
  1): the card artboard is as wide as the canvas and hugs its content's
  height; a door is as wide as the card and 192 high. The host still gives
  the canvas its height, worked out from the number of doors.
- The track is a layout: the line, its four stops, the red part and the
  truck's position are fractions of the door's width (`progress`, 0-100).
- The embossed mark on the door is gone.
- Created and Needs attention have their own view, without a track: the
  parcel (with a warning badge for the latter) and a line of advice (`hint`,
  the card's text, English and Ukrainian).
- The picture says what the status code says: the truck's place on the line
  differs for the sender's city, the road, the recipient's city and the
  courier; the end of the line is a branch, a parcel locker or a house
  (`place`), dim until the parcel is there, lit and pulsing when it waits,
  with a check once delivered.
- The pictures are generated by `scripts/art-to-rml.py`.
