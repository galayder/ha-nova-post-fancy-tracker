# Compact Parcel Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a second dashboard card, 64 px high, that shows one parcel and the total number of parcels and opens the full tracker (tabs and doors) in a popup when tapped.

**Architecture:** A pure module works out what the small card says (`src/brief.ts`). A new Rive artboard `ParcelBrief` draws it on a canvas (`src/brief-scene.ts`). A new Lit element holds that canvas and a native `<dialog>`; the dialog holds an ordinary `<nova-poshta-card>` created on open and removed on close. The big card gains only an optional starting tab.

**Tech Stack:** TypeScript, Lit, `@rive-app/webgl2` 2.55.1, Rive CLI / RML, Vitest, Vite.

**Spec:** `docs/superpowers/specs/2026-12-03-compact-card-design.md`

## Global Constraints

- Work on a new branch `feat/compact-card` created from the current `HEAD` with the working tree's uncommitted changes carried over.
- **No commits and no pushes**: the user commits only on request. Every task leaves its changes in the working tree. Where the executing skill expects a commit step, there is none.
- No `npm run rive:build` (publish), no `rive push`, no `npm run build` followed by a commit. Rive work is checked with `rive . --verify`, `rive inspect . --summary` and headless renders (`rive . --commands`), run from `rives/source/nova-poshta-tracker`.
- The demo (`ParcelDemo` artboard between `DEMO:BEGIN`/`DEMO:END` markers, `src/demo.ts`, `src/nova-poshta-demo-card.ts`, `tests/demo.test.ts`, its lines in `src/index.ts`, `package.json`, `README.md`) stays in the working tree and keeps working.
- Before npm/npx: `source ~/.nvm/nvm.sh && nvm use`. Python tests: `. .venv/bin/activate && pytest -q`.
- Phones never leave `api.py` / `parcels.py`; the API key is never printed. No Python changes in this plan.
- RML: look types and properties up with `rive schema <Type>` / `rive docs <topic>`; never guess. New ids go in the free range `0:3100`–`0:3299`. Siblings paint first-declared-on-top.
- Texts in English and Ukrainian, chosen as `src/strings.ts` already does.
- The big card (`custom:nova-poshta-card`) must look and behave as before.

## Review Focus

1. Ukrainian plural of the total for 11–14 and 21, 22, 25 (11 посилок, 21 посилка, 22 посилки, 25 посилок) — tested in Task 1.
2. Only outgoing parcels exist: the small card shows the first outgoing one and the popup opens on the Outgoing tab — tested in Task 1 (`tab`), wired in Task 4.
3. A long title and a long second line on a 250 px card: status and total stay whole, the rest is cut with an ellipsis — rendered in Task 2.
4. Closing the popup removes the inner card, so its WebGL context is freed; opening again makes a fresh one — Task 5, checked by reading the code path and noted for the browser check.
5. `hass` updates while the popup is open reach the inner card — Task 5.

---

### Task 1: What the small card says

**Files:**
- Modify: `src/strings.ts`
- Create: `src/brief.ts`
- Test: `tests/brief.test.ts`, `tests/strings.test.ts`

**Interfaces:**
- Consumes: `ParcelList`, `Parcel`, `Direction` (`src/parcels.ts`); `trackerState`, `poseForStatusCode`, `PREVIEW_STATE` (`src/tracker-state.ts`); `text` (`src/strings.ts`).
- Produces:
  ```ts
  // src/strings.ts — new keys: stageCreated, stageTransit, stageCourier, stagePickup,
  // stageDelivered, stageIssue, parcelOne, parcelFew, parcelMany
  export function parcelCount(hass: HomeAssistant | undefined, n: number): string;

  // src/brief.ts
  export interface Brief {
    title: string;      // line one, left
    status: string;     // line one, right; "" for a notice
    detail: string;     // line two, left
    total: string;      // line two, right; "" when there is nothing to count
    stage: number;      // TrackerState.stage of the parcel; 5 for empty/preview, 4 for unreachable
    progress: number;   // 0–100
    tab: Direction;     // the tab the popup opens on
    opens: boolean;     // whether a tap opens the popup
  }
  export function shortStatus(parcel: Parcel, hass?: HomeAssistant): string;
  export function briefFor(list: ParcelList, hass?: HomeAssistant): Brief;
  ```

Exact texts:

| key | en | uk |
|---|---|---|
| stageCreated | Created | Створено |
| stageTransit | In transit | У дорозі |
| stageCourier | With courier | У кур'єра |
| stagePickup | Ready for pickup | Можна забирати |
| stageDelivered | Delivered | Отримано |
| stageIssue | Needs attention | Потрібна увага |
| parcelOne | {n} parcel | {n} посилка |
| parcelFew | {n} parcels | {n} посилки |
| parcelMany | {n} parcels | {n} посилок |

- [ ] **Step 1: Write the failing tests**

`tests/strings.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { parcelCount } from "../src/strings";

const uk = { language: "uk", states: {} } as never;

describe("parcelCount", () => {
  it("is singular for one and plural otherwise in English", () => {
    expect(parcelCount(undefined, 1)).toBe("1 parcel");
    expect(parcelCount(undefined, 3)).toBe("3 parcels");
  });
  it("follows the Ukrainian plural forms", () => {
    expect([1, 2, 5, 11, 12, 14, 21, 22, 25].map((n) => parcelCount(uk, n))).toEqual([
      "1 посилка", "2 посилки", "5 посилок", "11 посилок", "12 посилок", "14 посилок", "21 посилка", "22 посилки", "25 посилок",
    ]);
  });
});
```

`tests/brief.test.ts` — build parcels with a helper `parcel(overrides)` giving every text field `""`, `Delivered: false`, `Number: "20450000000001"`:
```ts
describe("shortStatus", () => {
  it("names the stage, and the courier for code 101", () => {
    expect(["1", "5", "101", "7", "8", "9", "102"].map((StatusCode) => shortStatus(parcel({ StatusCode })))).toEqual([
      "Created", "In transit", "With courier", "Ready for pickup", "Ready for pickup", "Delivered", "Needs attention",
    ]);
  });
});

describe("briefFor", () => {
  it("shows the first incoming parcel and counts both lists", () => {
    const list = { source: "ok", parcels: [parcel({ StatusCode: "7", Sender: "Rozetka", Description: "Навушники", WarehouseRecipient: "Поштомат №3214" })], outgoing: [parcel({ Number: "20450000000002" }), parcel({ Number: "20450000000003" })] } as ParcelList;
    const brief = briefFor(list);
    expect(brief).toMatchObject({ status: "Ready for pickup", total: "3 parcels", stage: 2, progress: 100, tab: "incoming", opens: true });
    expect(brief.title).toBe(trackerState(list.parcels[0], "incoming").title);
    expect(brief.detail).toBe(trackerState(list.parcels[0], "incoming").etaLabel);
  });
  it("shows the first outgoing parcel when nothing is incoming, and opens on that tab", () => {
    const list = { source: "ok", parcels: [], outgoing: [parcel({ StatusCode: "5" })] } as ParcelList;
    expect(briefFor(list)).toMatchObject({ status: "In transit", total: "1 parcel", tab: "outgoing", opens: true });
  });
  it("says there are no parcels, without a total, and still opens", () => {
    expect(briefFor({ source: "ok", parcels: [], outgoing: [] })).toEqual({
      title: "NOVA POSHTA", status: "", detail: "No parcels on the way", total: "", stage: 5, progress: 0, tab: "incoming", opens: true,
    });
  });
  it("warns when Nova Poshta cannot be reached, and still opens", () => {
    expect(briefFor({ source: "unreachable", parcels: [], outgoing: [] })).toMatchObject({ title: "NOVA POSHTA", detail: "Can't reach Nova Poshta", stage: 4, opens: true, total: "" });
  });
  it("is a preview that does not open before an account is connected", () => {
    expect(briefFor({ source: "none", parcels: [], outgoing: [] })).toMatchObject({ title: "NOVA POSHTA", detail: PREVIEW_STATE.etaLabel, stage: 5, opens: false, total: "" });
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/brief.test.ts tests/strings.test.ts`
Expected: FAIL — `parcelCount` / `../src/brief` not found.

- [ ] **Step 3: Implement**

`parcelCount`: English uses `parcelOne` for 1, else `parcelMany`; Ukrainian uses `parcelOne` when `n % 10 === 1 && n % 100 !== 11`, `parcelFew` when `n % 10` is 2–4 and `n % 100` is not 12–14, else `parcelMany`.
`shortStatus`: `StatusCode` `"101"` → `stageCourier`; otherwise by `poseForStatusCode(code).stage`: 0 created, 1 transit, 2 pickup, 3 delivered, 4 issue.
`briefFor`: as the tests pin; the parcel is `list.parcels[0] ?? list.outgoing[0]`; the total counts `parcels.length + outgoing.length`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/brief.test.ts tests/strings.test.ts && npm run typecheck`
Expected: PASS, no type errors.

---

### Task 2: The `ParcelBrief` artboard

**Files:**
- Modify: `rives/source/nova-poshta-tracker/nova-poshta-tracker.rml` (new artboard after `ParcelCard`, before the `DEMO:BEGIN` artboard block; view model and instance beside `ParcelCardVM`; header comment)

**Interfaces:**
- Produces: artboard `ParcelBrief`, state machine `BriefSM`, view model `ParcelBriefVM` with strings `title`, `status`, `detail`, `total` and numbers `stage`, `progress`, `cornerRadius`. Default instance: title `ROZETKA · НАВУШНИКИ`, status `Ready for pickup`, detail `Поштомат №3214 · до 05.12`, total `3 parcels`, stage 2, progress 100, cornerRadius 12.
- Also in `ParcelCard`: the `Tab` layer's entry state gets a first transition, on `tab == 1`, to a new static state "Tab At Outgoing" (indicator at left 50 / right 0, Outgoing label white, Incoming grey, Outgoing list and shades shown), so a card told to start on Outgoing does not slide there. The unconditional transition to "Tab At Incoming" stays second.

Layout (all layout boxes; artboard style fixed width as the host sets it, fixed height 64):

- Root box: row, padding 10 left / 14 right, gap 12, centre-aligned vertically, graphite gradient `FF363B42`→`FF24282D` top to bottom, 1 px edge `1AFFFFFF`, corner radius bound to `cornerRadius`, `clip="true"`.
- Logo cell: 36×36, red `FFDA291C`, radius 8, the white mark at scale 0.9 (the same paths as the tab bar's logo cell).
- Text column (fill): two rows, gap 4.
  - Row one: `title` (fill, ellipsis, no wrap; 11 px, weight 600, letter spacing 0.6, kraft `FFE6CDB0`) and `status` (hug, never cut; 13 px, weight 600, white).
  - Row two: `detail` (fill, ellipsis, no wrap; 12.5 px, grey `FFAEB4BB`) and `total` (hug; 12 px, `99FFFFFF`).
- Hairline: an absolute box pinned to the bottom, 2 high, full width, `1AFFFFFF`; inside it a red `FFDA291C` box whose width is `progress` per cent (the same bind and converter the door's Track Progress uses).
- `BriefSM`: layer "Attention" — status text colour red `FFFF6B5E` when `stage == 4`, white otherwise; layer "Appear" — the root fades in and rises 10 px over 24 frames once, as the door's Appear layer does.

- [ ] **Step 1: Author the artboard, view model, instance and the `ParcelCard` entry state**

- [ ] **Step 2: Verify**

Run: `rive . --verify && rive inspect . --summary`
Expected: `0 errors, 0 warnings`; `"problems": []`; an artboard named `ParcelBrief` in the summary.

- [ ] **Step 3: Render and look**

With `rive . --commands` (`artboard ParcelBrief`, `viewport 400x64`, `advance 40`, `screenshot …`): the default instance at 400 wide; the same at 250 wide; with `data` lines setting a 60-character `title` and `detail` at 250 wide; with `data stage=4`. View each PNG.
Expected: two tidy lines beside the logo cell; status and total whole at every width, title and detail cut with an ellipsis; the hairline full and red at progress 100; the status red at stage 4.

- [ ] **Step 4: Check the big card is unchanged**

Render `ParcelCard` at 400×238 after `advance 40`, and again after a click on the Outgoing tab plus `advance 60`.
Expected: identical in look to before this task (indicator on Incoming at rest; slides to Outgoing on click).

---

### Task 3: Shared pieces and the big card's starting tab

**Files:**
- Create: `src/card-config.ts`
- Modify: `src/parcels.ts`, `src/nova-poshta-card.ts`, `src/card-scene.ts`, `src/card-layout.ts`
- Test: `tests/card-config.test.ts`, `tests/parcels.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/card-config.ts
  export function checkConfig(config: unknown): NovaPoshtaCardConfig; // returns a copy; throws the messages setConfig throws today

  // src/parcels.ts
  export function sourcesChanged(prev: HomeAssistant | undefined, next: HomeAssistant | undefined, entity?: string): boolean;

  // src/card-layout.ts
  export const BRIEF_HEIGHT = 64;

  // src/card-scene.ts — CardScene constructor gains a third, optional argument
  constructor(canvas: HTMLCanvasElement, events: CardSceneEvents, startTab: Direction = "incoming")

  // src/nova-poshta-card.ts
  @property({ attribute: false }) startTab?: Direction; // read once, when the scene is created
  ```

- [ ] **Step 1: Write the failing tests**

`tests/card-config.test.ts`:
```ts
describe("checkConfig", () => {
  it("returns a copy of a valid config", () => {
    const config = { type: "custom:x", entity: "sensor.a", name: "Parcels", max_parcels: 2 };
    expect(checkConfig(config)).toEqual(config);
    expect(checkConfig(config)).not.toBe(config);
  });
  it("rejects what is not a config, and wrong types, with the card's messages", () => {
    expect(() => checkConfig(undefined)).toThrow("Invalid configuration");
    expect(() => checkConfig({ type: "x", entity: 5 })).toThrow("'entity' must be an entity id");
    expect(() => checkConfig({ type: "x", name: 5 })).toThrow("'name' must be text");
    expect(() => checkConfig({ type: "x", max_parcels: "3" })).toThrow("'max_parcels' must be a number");
  });
});
```

Added to `tests/parcels.test.ts` (use that file's existing helpers for a `hass` with one account sensor):
```ts
describe("sourcesChanged", () => {
  it("is false when another entity changed and true when an account's sensor did", () => {
    const before = hassWith(sensor);                       // the file's existing fixture
    const unrelated = { ...before, states: { ...before.states, "light.kitchen": { entity_id: "light.kitchen", state: "on" } } };
    const changed = { ...before, states: { ...before.states, [sensor.entity_id]: { ...sensor } } };
    expect(sourcesChanged(before, unrelated)).toBe(false);
    expect(sourcesChanged(before, changed)).toBe(true);
    expect(sourcesChanged(undefined, before)).toBe(true);
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/card-config.test.ts tests/parcels.test.ts`
Expected: FAIL — `checkConfig` / `sourcesChanged` not exported.

- [ ] **Step 3: Implement**

`checkConfig` and `sourcesChanged` are the bodies of today's `setConfig` checks and of the sensor comparison in `shouldUpdate`, moved; `NovaPoshtaCard` calls them. `CardScene` on load, when `startTab` is `"outgoing"`, sets the view model's `tab` to 1 before its first `sync()`. `NovaPoshtaCard` initialises its `tab` state from `startTab` and passes it to `CardScene`.

- [ ] **Step 4: Run everything**

Run: `npm test && npm run typecheck`
Expected: all suites PASS (the demo test included), no type errors.

---

### Task 4: The small scene on a canvas

**Files:**
- Create: `src/brief-scene.ts`

**Interfaces:**
- Consumes: `Brief` (Task 1); `assetUrl`, `./rive-runtime`, `doorRadius` as `src/card-scene.ts` uses them; artboard `ParcelBrief` / `BriefSM` (Task 2).
- Produces:
  ```ts
  export interface BriefSceneEvents { onReady(): void; onError(message: string): void; }
  export class BriefScene {
    constructor(canvas: HTMLCanvasElement, events: BriefSceneEvents);
    /** Shows `brief`; safe to call before the file has loaded. */
    update(brief: Brief, radius: number): void;
    /** Call when the canvas changed size. */
    resize(): void;
    /** Frees the Rive instance and the canvas's WebGL2 resources. */
    destroy(): void;
  }
  ```

No unit test: the class is a thin adapter over the WebGL runtime, like `CardScene`, which has none. Its check is the type check and Task 5's build.

- [ ] **Step 1: Implement `BriefScene`**

Model it on `CardScene`: `Fit.Layout` with `layoutScaleFactor: 1`, `autoBind: true`, write only values that changed, the same pixel-ratio rule.

- [ ] **Step 2: Type check**

Run: `npm run typecheck`
Expected: no errors.

---

### Task 5: The compact card element

**Files:**
- Create: `src/nova-poshta-compact-card.ts`
- Modify: `src/index.ts`, `src/types.ts` (nothing new is needed in the config type unless the type check asks), `README.md`

**Interfaces:**
- Consumes: `briefFor` (Task 1), `BriefScene` (Task 4), `checkConfig`, `sourcesChanged`, `BRIEF_HEIGHT`, `startTab` (Task 3), `collectParcels`, `maxParcels`, `NOVA_POSHTA_CARD_TAG`, `NOVA_POSHTA_CARD_EDITOR_TAG`.
- Produces: `export const NOVA_POSHTA_COMPACT_CARD_TAG = "nova-poshta-compact-card"`, `export class NovaPoshtaCompactCard extends LitElement`.

Behaviour, exactly:

- Card API: `setConfig` → `checkConfig`; `getStubConfig()` → `{}`; `getConfigElement()` as the big card's; `getCardSize()` → 1; `getGridOptions()` → `{ columns: 12, min_columns: 6, rows: 1 }`.
- Renders `<ha-card>` with the optional `name` title (same class and style as the big card) and a canvas `BRIEF_HEIGHT` px high, 100 % wide. The canvas wrapper is a `role="button"` element, `tabindex="0"` when `brief.opens`, with `aria-label` = `[title, status, detail, total]` non-empty parts joined by `", "`; click, Enter and Space open the popup when `brief.opens`.
- `shouldUpdate`: as the big card — on a lone `hass` change, only when themes, language or `sourcesChanged`.
- The scene is created on first render / connect and destroyed on disconnect; a `ResizeObserver` on the canvas calls `resize()`. The corner radius is measured as the big card does.
- Popup: a `<dialog>` in the shadow root. On open: create a `nova-poshta-card` element, set `startTab = brief.tab`, call `setConfig({ type: "custom:nova-poshta-card", entity, max_parcels })` with the small card's values, set `hass`, append it into the dialog's body, then `showModal()`. While open, every `hass` set on the small card is also set on the inner card. On the dialog's `close` event (Escape, close button) and on a click on the backdrop (a click whose target is the dialog itself): close and remove the inner card.
- Dialog style: no border, no padding, transparent background, width `min(420px, 100vw - 32px)`; `::backdrop` `rgba(0, 0, 0, 0.6)`; a round 32 px "×" button positioned above the top right corner, outside the tracker, with `aria-label` from the existing or a new `close` string ("Close" / "Закрити").
- `src/index.ts`: define the element and push the picker entry `{ type: NOVA_POSHTA_COMPACT_CARD_TAG, name: "Nova Post Fancy Tracker (compact)", description: "One parcel and the total on a small card; tap for the full tracker.", preview: true, documentationURL }` — beside the existing entries, leaving the demo lines as they are.
- `README.md`: a short "Compact card" section (YAML `type: custom:nova-poshta-compact-card`, what it shows, that a tap opens the tracker, its options), a row for each new source file in the file table, and `ParcelBrief` / `ParcelBriefVM` in the scene's description.

- [ ] **Step 1: Write the failing test for the accessible label**

Put the label in a pure helper so it can be tested: `export function briefLabel(brief: Brief): string` in `src/brief.ts`; in `tests/brief.test.ts`:
```ts
it("reads as one line for a screen reader, skipping empty parts", () => {
  expect(briefLabel({ title: "ROZETKA · НАВУШНИКИ", status: "Ready for pickup", detail: "Поштомат №3214", total: "3 parcels", stage: 2, progress: 100, tab: "incoming", opens: true }))
    .toBe("ROZETKA · НАВУШНИКИ, Ready for pickup, Поштомат №3214, 3 parcels");
  expect(briefLabel({ title: "NOVA POSHTA", status: "", detail: "No parcels on the way", total: "", stage: 5, progress: 0, tab: "incoming", opens: true }))
    .toBe("NOVA POSHTA, No parcels on the way");
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run tests/brief.test.ts`
Expected: FAIL — `briefLabel` not exported.

- [ ] **Step 3: Implement `briefLabel`, the element, the registration, the `close` string and the README**

- [ ] **Step 4: Run everything**

Run: `npm test && npm run typecheck && npx vite build --outDir /tmp/np-compact-build --emptyOutDir`
Expected: all suites PASS; no type errors; the build succeeds (into `/tmp`, so the committed frontend bundle is untouched) and its JS contains `nova-poshta-compact-card`.

- [ ] **Step 5: Python suite still green**

Run: `. .venv/bin/activate && pytest -q`
Expected: `115 passed`.

---

## After the last task

The whole-branch review runs on the working tree's diff against `HEAD` (there are no commits to range over). The final message says plainly that nothing was seen in a browser or Home Assistant: the popup, touch, the tracker scrolling inside the dialog, and whether the popup opens on the right tab without a slide are the user's to try after a deploy.
