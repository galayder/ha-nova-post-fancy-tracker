# Rive Card With Incoming/Outgoing Tabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The whole card (two tabs and the list of locker doors) is one Rive artboard that the Rive CLI previewer shows with sample parcels, Home Assistant fills with real ones, and the integration supplies outgoing parcels for.

**Architecture:** `nova-poshta-tracker.rml` gets a main artboard `ParcelCard` whose view model holds two lists of the existing door's view model; the door becomes a list component. The card element owns one canvas and one Rive instance, rebuilds the two lists from the sensors and sizes the canvas to the selected tab. The integration adds an `outgoing` sensor attribute built from the account's own waybills.

**Tech Stack:** Rive CLI (RML), `@rive-app/webgl2` 2.55, Lit 3, TypeScript, Vitest; Python, Home Assistant, pytest.

**Spec:** `docs/superpowers/specs/2026-12-02-rive-card-tabs-design.md`

## Global Constraints

- Node 24 (`.nvmrc`): run `source ~/.nvm/nvm.sh && nvm use` before any `npm` command.
- RML: never guess a type or property. Look it up with `rive schema <Type>` and `rive docs <topic>` (see `rives/source/nova-poshta-tracker/AGENTS.md`).
- No `rive --publish`, `rive push` or `npm run rive:build` while iterating. Check with `rive . --verify`, `rive inspect . --summary`, `rive . --screenshot`, `rive . --commands`. `npm run rive:build` runs once, in Task 2, after the owner approved the preview.
- The artboard is 400 units wide. A door is 400 × 192. The seam between doors is 6 units.
- `tab`: 0 incoming, 1 outgoing.
- The sensor's state and its `parcels` attribute do not change. Phones never leave `parcels.py` or `api.py`.
- Card text exists in English and Ukrainian (`src/strings.ts`).
- Commit only when the owner asks; the commit steps below are where a commit belongs once he does.

## Review Focus

1. A tab with more parcels than `max_parcels`: the canvas is as tall as the shown doors only, and "+N more" counts that tab's remainder.
2. The same number in both lists (a waybill to oneself): it is incoming only.
3. Switching tabs when the two lists differ in length: the card's height follows without a stale gap or clipped door.
4. The card detached and reattached by Home Assistant (view switch): lists are rebuilt, no duplicate doors.
5. An account whose own-waybill list is cut short at 5 pages: outgoing shows what was read, with no error.

---

### Task 1: The card artboard in the Rive file

**Files:**
- Modify: `rives/source/nova-poshta-tracker/nova-poshta-tracker.rml`
- Modify: `rives/source/nova-poshta-tracker/rive.yaml` (`main: "ParcelCard"`)
- Modify: `package.json` (script `"rive:preview": "rive rives/source/nova-poshta-tracker"`)

**Interfaces:**
- Produces, for Task 2:
  - artboard `ParcelCard`, state machine `CardSM`, view model `ParcelCardVM` with `incoming` (list), `outgoing` (list), `tab` (number), `incomingLabel`, `outgoingLabel` (strings);
  - list items are instances of `ParcelTrackerVM`, whose properties are unchanged: `stage`, `progress`, `statusLabel`, `etaLabel`, `isArrived`, `title`, `number`, `cornerRadius`;
  - layout constants: tab bar height `TAB_BAR` (the builder picks it, about 44 units, and records it in the file's header comment), door 192, seam 6.

- [ ] **Step 1: Read the docs this task rests on**

`rive docs data` (sections "Lists and repeated artboards", "Writing a value back from a listener"), `rive docs layout`, `rive docs state-machines`, `rive docs format` ("Making an artboard nestable"), `rive docs gotchas`.

- [ ] **Step 2: Make the door a list component**

`ParcelTracker` gets `isComponent="true"` and a root `ComponentAsset`. Its root layout box is fixed on both axes (400 × 192); the `Door` box inside still fills it.

- [ ] **Step 3: Add `ParcelCardVM` and the sample instances**

Named `ParcelTrackerVM` instances: four incoming (stages 2, 1, 0, 3), three outgoing (stages 1, 4, 3), one idle (stage 5, "No parcels on the way"). Titles and numbers are invented, in the style of the existing default. The default `ParcelCardVM` instance lists the four and the three, `tab` 0, labels "Incoming · 4" and "Outgoing · 3". A second instance, `Empty`, lists the idle one in both.

- [ ] **Step 4: Build the `ParcelCard` artboard**

A column: the tab bar (two equal tabs, graphite, white text, red marker under the selected one), then two layout boxes, each holding an `ArtboardComponentList` bound to one list, column direction, 6-unit gap. The box of the unselected tab has `displayValue` none. The artboard's height hugs its content.

- [ ] **Step 5: Make the tabs switch**

`CardSM`: a click listener on each tab writes 0 or 1 to `tab` (`ListenerViewModelChange`, `direction="true"`); the selected tab's marker and which list box is displayed follow `tab`.

- [ ] **Step 6: Verify**

Run in `rives/source/nova-poshta-tracker`:
`rive . --verify` → `0 errors, 0 warnings`.
`rive inspect . --summary` → `"problems": []`, and the `ViewModelInstanceListItem` check from `rive docs data` ("Checking the rows") lists 9 items whose `viewModelId` equals `ParcelTracker`'s.
`rive . --commands` with: `advance 1`, `screenshot card-incoming.png`, a `pointer` click on the second tab, `advance 30`, `screenshot card-outgoing.png`, `data-dump -`. Expected: four doors in the first capture, three different ones in the second, `tab` is 1 in the dump. Look at both pngs.
`rive . --screenshot --data=cornerRadius=…` is not available on the card (the property is per door); instead check one door's radius by editing a sample instance's `cornerRadius` to 30, capturing, and restoring it.

- [ ] **Step 7: Show the owner**

Start `npm run rive:preview` in the background and ask the owner to look. Do not go on to Task 2 before he says the look is right.

- [ ] **Step 8: Commit** — `feat: the whole card as a Rive artboard with tabs and sample parcels`

### Task 2: The card draws the Rive card

**Files:**
- Create: `src/card-layout.ts`, `tests/card-layout.test.ts`
- Modify: `src/nova-poshta-card.ts`, `src/strings.ts`, `src/parcels.ts`, `src/tracker-state.ts`, `src/index.ts`, `tests/parcels.test.ts`, `tests/tracker-state.test.ts`
- Delete: `src/tracker-row.ts`
- Rebuilt: `rives/compiled/nova-poshta-tracker.riv`, `custom_components/nova_poshta_tracker/frontend/*`

**Interfaces:**
- Consumes: Task 1's names and constants.
- Produces, for Task 3: `Parcel` gains `Recipient: string` ("" for incoming); `collectParcels` returns `{ source, parcels, outgoing }`, reading the sensors' `outgoing` attribute (absent → `[]`).

- [ ] **Step 1: Failing tests for the layout maths**

```ts
// tests/card-layout.test.ts
expect(cardHeight(0)).toBe(TAB_BAR + 192);            // an empty tab still shows one door
expect(cardHeight(1)).toBe(TAB_BAR + 192);
expect(cardHeight(3)).toBe(TAB_BAR + 3 * 192 + 2 * 6);
expect(canvasHeight(3, 800)).toBe(cardHeight(3) * 2); // 800 px wide: scale 2
expect(artboardRadius(12, 800)).toBe(6);
expect(artboardRadius(500, 400)).toBe(96);            // never rounder than a pill
```

- [ ] **Step 2: Run** `npm test` → the new file fails (module not found).

- [ ] **Step 3: Implement `src/card-layout.ts`**

`ARTBOARD_WIDTH = 400`, `DOOR_HEIGHT = 192`, `SEAM = 6`, `TAB_BAR`; `cardHeight(doors: number): number`, `canvasHeight(doors: number, widthPx: number): number`, `artboardRadius(radiusPx: number, widthPx: number): number`.

- [ ] **Step 4: Failing tests for the data**

```ts
// tests/parcels.test.ts
it("reads outgoing parcels from the sensors' outgoing attribute", …
  expect(numbers({ parcels: list.outgoing })).toEqual(["2", "3"]));
it("lists a number that is both incoming and outgoing as incoming only", …);
it("gives an empty outgoing list when the attribute is missing", …);
// tests/tracker-state.test.ts
it("titles an outgoing parcel by its recipient", …
  expect(trackerState(parcel("1", { Recipient: "Олена", Description: "Книги" }), "outgoing").title).toBe("ОЛЕНА · КНИГИ"));
// strings
expect(text(hass("uk"), "incoming", 3)).toBe("Вхідні · 3");
expect(text(hass("en"), "outgoing", 0)).toBe("Outgoing");
```

- [ ] **Step 5: Implement them**

`parcels.ts`: `Recipient` field, `outgoing` in `ParcelList`, `parcelTitle(parcel, direction)`. `tracker-state.ts`: `trackerState(parcel, direction: "incoming" | "outgoing" = "incoming")`. `strings.ts`: `incoming` ("Incoming · {n}" / "Вхідні · {n}"), `outgoing` ("Outgoing · {n}" / "Вихідні · {n}"), the count part dropped when 0; `emptyOutgoing` ("No parcels sent" / "Відправлень немає").

- [ ] **Step 6: Rework `src/nova-poshta-card.ts`**

One `<canvas>` in `ha-card`, between the title and the "+N more" note. Rive is created as `tracker-row.ts` did (keep its `destroyRive`, `connectedCallback` rebuild and load-error handling), with artboard `ParcelCard`, state machine `CardSM`, `autoBind`, `Fit.Layout` and `layoutScaleFactor = canvas width / 400`. On every update and resize: set the two labels; rebuild `incoming` and `outgoing` (one `ParcelTrackerVM` instance per shown parcel, reused by number; an empty list gets one `noticeState` door; unreachable gets the unreachable door in both); set each door's `cornerRadius` from `artboardRadius`; set the canvas's CSS height from `canvasHeight` for the selected tab. Subscribe to `tab` so a click re-sizes the canvas and re-renders the "+N more" note. `getCardSize` uses the selected tab. Remove `tracker-row` from `index.ts`.

- [ ] **Step 7: Verify**

`npm test` → all pass. `npm run rive:build` (the one publish), then `npm run ha:deploy`. In the browser at `http://192.168.3.11:8123`: both tabs show, clicking switches and the card's height follows, the door corners meet the card's, no console errors, the refresh button still works.

- [ ] **Step 8: Commit** — `feat: card draws the Rive card: one canvas, two tabs`

### Task 3: Outgoing parcels in the integration

**Files:**
- Modify: `custom_components/nova_poshta_tracker/api.py`, `parcels.py`, `coordinator.py`, `sensor.py`
- Test: `tests_py/test_api.py`, `tests_py/test_parcels.py`, `tests_py/test_init.py`

**Interfaces:**
- Consumes: the `outgoing` attribute shape Task 2 reads.
- Produces:
  - `NovaPoshtaClient.async_get_numbers(now, phone) -> Numbers`, a frozen dataclass `Numbers(incoming: dict[str, str], outgoing: dict[str, str])`; `outgoing` maps number → recipient's name from the list (`RecipientContactPerson`, else `RecipientDescription`; check the field names against a real answer);
  - `to_parcel(row, sender_hint="", recipient_hint="", outgoing=False)`; outgoing records carry `Recipient` (`CounterpartyRecipientDescription`, else `RecipientFullNameEW`/`RecipientFullName`, else the hint);
  - coordinator data: `ParcelData(incoming: list[dict], outgoing: list[dict])`; the sensor's attributes are `{"parcels": incoming, "outgoing": outgoing}`.

- [ ] **Step 1: Check the real API**

With the owner's key on the test instance, call `InternetDocument.getOutgoingDocumentsByPhone` once (same dates as the incoming call). If it answers with rows, outgoing numbers come from it and from the own-waybill list; if it is an unknown method, from the own-waybill list only. Record the answer in a comment above `async_get_numbers`.

- [ ] **Step 2: Failing tests**

```py
# test_api.py
async def test_own_waybills_to_others_are_outgoing(...)      # numbers.outgoing == {"204…2": "Олена Коваль"}
async def test_a_waybill_to_the_account_itself_is_incoming_only(...)
async def test_no_outgoing_when_the_phone_is_unknown(...)    # nothing can be told apart: outgoing == {}
# test_parcels.py
def test_outgoing_record_names_the_recipient_and_no_phone()  # keys == FIELDS + Delivered + Recipient
def test_incoming_record_has_no_recipient()
def test_delivered_outgoing_kept_24h()
# test_init.py
async def test_sensor_lists_outgoing_separately(...)         # state counts incoming only
async def test_outgoing_attribute_is_not_recorded(...)
```

- [ ] **Step 3: Run** `pytest` → the new tests fail.

- [ ] **Step 4: Implement**

`active_parcels` is called once per direction, each with its own first-seen dict. Tracking is one batch over both sets of numbers. `_unrecorded_attributes` gains `outgoing`.

- [ ] **Step 5: Verify**

`pytest` → all pass. `npm run ha:deploy`; the sensor on the test instance has an `outgoing` attribute and the card's second tab shows it.

- [ ] **Step 6: Version and docs**

`0.4.0` in `package.json` and `manifest.json` (`npm run check:version` passes). README: the tabs, the `outgoing` attribute, `npm run rive:preview` under Development.

- [ ] **Step 7: Commit** — `feat: outgoing parcels (0.4.0)`
