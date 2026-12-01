# Nova Poshta Tracker as a one-install Home Assistant integration

Date: 2026-12-01. Status: awaiting approval. Revision 3 (account only, full-size
tracker rows). Approved by the owner in conversation on 2026-12-01.

## Intent

Today the card needs three manual steps: paste a REST sensor with an API key
into `configuration.yaml`, copy `dist/` into `/config/www`, and register a
dashboard resource. The owner wants someone to install it from HACS (or from a
link on the GitHub page), connect their Nova Poshta account once, and from then
on see every parcel coming to them on the dashboard without doing anything,
the way the Nova Post phone app does.

## Goals

- One HACS install gives both the parcel data and the card.
- Connecting an account is one dialog: a link to the Nova Poshta key page, one
  paste field, then the user's real incoming parcels shown before saving.
- After that, parcels appear and disappear on their own.
- One card, added once, lists every active parcel with the animated tracker.
- No YAML, no file copying, no dashboard resource; works on storage-mode and
  YAML-mode dashboards.

## Non-goals

- Signing in with phone and SMS inside Home Assistant, or reusing Nova
  Poshta's own web-app identity. Decided against: fragile, and it trains users
  to type their login into a third-party add-on.
- "Sign in with Nova Poshta" (OAuth). Needs Nova Poshta to register the
  integration as an app; the owner may ask them later.
- Tracking a parcel by typing its number. The owner decided the account is
  required; there is no manual entry.
- Supporting the old hand-written REST sensor in the card.
- A compact one-line tracker row (a new Rive scene).
- Outgoing parcels (ones the user sends).
- One sensor per account parcel, notifications, blueprints, parcel history.
- Nova Poshta's logo or brand assets.
- Publishing: pushing to GitHub, the first release and the `hacs/default`
  submission are separate steps the owner confirms.

## Anti-goals

- Any step that needs YAML or a dashboard resource.
- A second repository or second HACS install for the card.
- Phone numbers, payment data or the API key showing up in entity attributes,
  logs or diagnostics.
- A dashboard that breaks or slows down when the account has many parcels.

## Constraints and facts

- Checked 2026-12-01: `TrackingDocument.getStatusDocuments` at
  `https://api.novaposhta.ua/v2.0/json/` answers with `"apiKey": ""`. An
  unknown number returns `success: true`, `StatusCode: "3"`,
  `Status: "Номер не знайдено"`. A wrong non-empty key returns
  `success: false`, `errors: ["API key incorrect"]`.
- NOT checked against the live API (no key available yet): the account list.
  Two existing integrations (`krasnoukhov/homeassistant-nova-poshta`,
  `munris-vlad/ha-nova-poshta`) call
  `InternetDocument.getIncomingDocumentsByPhone` with only the personal API
  key and `methodProperties` `DateTimeFrom`, `DateTimeTo` (`dd.mm.YYYY`),
  `Page`; pages hold up to 100 rows. Row fields used by the second one:
  `Number`, `TrackingStatusCode`, `TrackingStatusName`,
  `ScheduledDeliveryDate`, `ArrivalDateTime`, `ReceivingDateTime`,
  `DeletionMark`, `CargoDescription`, `CounterpartySenderDescription`,
  `SenderName`, `CityRecipientDescription`, `RecipientAddressDescription`.
  The first build task is to confirm method, parameters and fields with the
  owner's key (to be put in the git-ignored `.env.local`) and adjust.
- Checked 2026-12-01 with the owner's key: the call succeeds with a personal
  key and no phone parameter, and answers
  `{"success": true, "data": [{"result": []}], "info": {"totalCount": 0}}`
  for both parameter styles (`DateTimeFrom`/`DateTimeTo`/`Page`, and
  `DateFrom`/`DateTo` with ` 00:00:00` plus `Limit`), over up to 730 days.
  So the envelope is confirmed (`data[0].result`), but no row has been seen:
  row field names are still unconfirmed, and it is open whether this account
  really has no incoming parcels.
- A personal key is created at
  `https://new.novaposhta.ua/dashboard/settings/developers`.
- HACS installs one category per repository. For an integration it copies
  `custom_components/<domain>/`, so the built card files are committed there.
- The card resolves the `.wasm` and `.riv` files relative to its own URL
  (`src/assets.ts`).
- Each tracker today is its own `<canvas>` with its own Rive WebGL2 instance
  (`src/nova-poshta-card.ts`). Browsers allow only a limited number of WebGL
  contexts per page.
- Home Assistant loads a custom integration only once it has a config entry,
  so the card appears in the picker after the first account or parcel is
  added, plus one browser reload.
- Domains already used by other custom integrations: `nova_poshta`,
  `nova_poshta_account`, `nova_post`.
- GitHub repo `galayder/ha-nova-post-tracker` exists, is public and empty.
  Nothing is committed locally yet.

## Approaches considered

Packaging:

1. **One integration repository that carries the card (chosen by the owner).**
2. Two repositories, integration plus HACS dashboard plugin. Rejected: two
   installs.

Getting parcels:

1. **Personal API key pasted once; the account's incoming parcels fetched
   automatically (chosen by the owner). No other way to add parcels.**
2. Tracking numbers typed by hand, alone or as a second choice. Dropped by
   the owner.
3. Phone/SMS login inside HA, or borrowing the cabinet's sign-in. Rejected,
   see non-goals.

Dashboard:

1. **One card listing all active parcels, each a full-size tracker (chosen
   by the owner).**
2. One card showing only the most urgent parcel. Not chosen.
3. One card per parcel. Rejected: manual work per parcel.

## Design

### Repository layout

```
custom_components/nova_poshta_tracker/
  __init__.py, manifest.json, const.py
  config_flow.py     the dialogs
  api.py             Nova Poshta calls and the parcel shape
  coordinator.py     polling
  sensor.py
  translations/en.json, uk.json
  frontend/          BUILT, committed: nova-poshta-card.js, rive.wasm,
                     rive_fallback.wasm, nova-poshta-tracker.riv
src/, rives/, tests/ card sources, as today
Python tests in their own folder
hacs.json            { "name": "Nova Poshta Tracker", "homeassistant": ... }
```

`dist/` and `examples/` go away. Vite builds into `frontend/`, no sourcemap.
Domain: `nova_poshta_tracker`.

### The parcel shape

Each row of the account list is turned into one record. Keys keep the names
the card already uses:

| Key | Meaning |
|---|---|
| `Number` | tracking number |
| `StatusCode` | Nova Poshta status code, as a string |
| `Status` | status text from the API (Ukrainian) |
| `WarehouseRecipient` | where it is collected |
| `ScheduledDeliveryDate` | expected date |
| `Sender` | sender name |
| `Description` | contents |

Nothing else from the API is exposed.

### Setup dialog

One path: connect the account.

```
Connect your Nova Poshta account
1. Open your key page ↗
2. Create a key, copy it, paste it here:  [ .............. ]
```

- The link opens the developer settings page in a new tab.
- On submit the integration fetches the account's incoming parcels. Errors on
  this step: `invalid_key`, `cannot_connect`.
- Confirm step lists what was found ("3 parcels on their way" and one line
  each, or "No parcels right now, new ones will show up on their own"), then
  Add or Back.
- The same account cannot be added twice. Several different accounts (people
  in the household) can be.
- If the key later stops working, Home Assistant's standard "reauthenticate"
  prompt asks for a new one.

Dialog text in English and Ukrainian.

### Sensors

One sensor per account. State is the number of active parcels. An attribute
`parcels` holds the list of parcel records, sorted: ready for pickup first,
then by expected date. The attribute is kept out of the recorder. A marker
attribute lets the card find this integration's sensors.

### Which parcels are active

- An account parcel is listed from creation until 24 hours after delivery
  (codes 9, 10, 11), then dropped. Parcels the API marks deleted are dropped.
  Refused or returned parcels stay while the API lists them in the lookback
  window and show as an issue.
- Lookback window for the account list: builder's call (around 60 days).

### Polling

- Every 15 minutes per account, for as long as the entry exists.
- Home Assistant's shared HTTP session; no Python requirements.
- A failed request makes the sensor unavailable until the next success. A
  rejected key starts reauthentication.

### Serving and loading the card

On integration setup, once per Home Assistant run: serve `frontend/` at a
fixed URL with cache headers, and load `nova-poshta-card.js` on every
dashboard through the frontend's extra-module mechanism, with the integration
version as `?v=`. No Lovelace resource is created.

### The card

```
┌ Nova Poshta ─────────────────────────────┐
│ ROZETKA · НАВУШНИКИ        20450123456789 │
│ ●━━━━🚐━━━○━━━━○   В дорозі · 03.12        │
│ ЕПІЦЕНТР · ЛАМПА           20450987654321 │
│ ●━━━━●━━━━●🚐━━○   У відділенні №12        │
│ +2 more                                   │
└───────────────────────────────────────────┘
```

- With no `entity`, the card shows every parcel from all connected accounts,
  deduplicated by number, in the sort order above. This is the default the
  card picker offers.
- With `entity` set to an account sensor it shows that account only.
- Each parcel is a row: a small header (sender · contents, or "Nova Poshta";
  the number on the right) and the existing tracker at its current full size
  (400 × 160 scene, status and date lines inside the animation). The
  animation, statuses and view model are unchanged. The sketch above is
  schematic; rows are as tall as today's card.
- At most `max_parcels` rows are drawn (default 3, a card option); the rest
  are summarised as "+N more". This keeps the number of live animations
  bounded. If Rive can share one renderer across canvases, the builder may
  use that, but the cap stays.
- No parcels: one quiet line, "No parcels on the way", no animation.
- Before any sensor exists (card picker preview): the current preview pose.
- Card options: `entity`, `name` (card title), `max_parcels`. The editor's
  entity picker is limited to this integration's sensors.
- The card's size reported to the dashboard follows the number of rows.

### Developer tooling

- `npm run build` writes into `frontend/`.
- `npm run ha:deploy` copies `custom_components/nova_poshta_tracker/` to
  `/config/custom_components/` over SSH and restarts Core; it removes the
  `extra_module_url` line it used to add to `configuration.yaml`.
- Version lives in `package.json` and `manifest.json`; they must match.

### Checks and release

- Python tests, API faked: the dialog (success, bad key, cannot connect,
  duplicate, reauthentication), the parcel shape, which parcels count as
  active, sorting, and that no phone or key reaches attributes.
- Card tests (vitest): collecting and deduplicating parcels from sensors,
  the cap, the existing status mapping.
- GitHub Actions: hassfest, HACS validation, Python tests, `npm test`,
  `npm run build`, and a check that committed `frontend/` matches a fresh
  build and the two versions match.
- A release is a `vX.Y.Z` tag with a GitHub release.

### README

Install: "Open in HACS" button
(`my.home-assistant.io/redirect/hacs_repository/?owner=galayder&repository=ha-nova-post-tracker&category=integration`),
restart, "Add integration" button
(`.../redirect/config_flow_start/?domain=nova_poshta_tracker`), paste the key,
reload the browser, add the card. It says plainly what the key
gives access to and that it is stored only in Home Assistant. The REST sensor
snippet and `/config/www` instructions are removed.

## Build order and the unverified account call

The account is the only data source, so the build starts with one real
request using the owner's key from `.env.local`:

- Works as described: build as designed.
- Works but rows lack status, pickup place or date: list the numbers from the
  account call and fill the rest in through `getStatusDocuments` (keyless, it
  takes many numbers per request).
- Does not work with a personal key at all: stop and go back to the owner.

## Left to the builder

- File, class and entity names; device registry entries; `integration_type`;
  served URL; the marker attribute's name.
- A stable identity for an account entry that is not the raw key.
- Minimum Home Assistant version for the APIs used.
- How the integration icon is supplied (a generic parcel icon).
- Splitting the card into a row element; whether rows off-screen pause.
- Test layout and Python tooling.
