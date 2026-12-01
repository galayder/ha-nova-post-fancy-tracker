# Nova Poshta Tracker HACS Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the card repo into one HACS integration that connects a Nova Poshta account by API key, keeps a sensor with the account's incoming parcels, and ships and auto-loads a card listing them all.

**Architecture:** A Python custom component (`custom_components/nova_poshta_tracker`) polls `InternetDocument.getIncomingDocumentsByPhone` through a `DataUpdateCoordinator`, exposes one sensor per account (state = parcels not yet delivered, attribute `parcels` = list), serves its own `frontend/` folder and registers the card bundle as an extra frontend module. The existing Lit/Rive card is split into a per-parcel row element and a list card that reads the sensors. Vite builds straight into `frontend/`, which is committed.

**Tech Stack:** Python 3.14 (`/opt/homebrew/bin/python3.14`), Home Assistant, `pytest-homeassistant-custom-component`; TypeScript, Lit 3, `@rive-app/webgl2`, Vite 8, Vitest; Node 24 (`nvm use` — the shell default v20.12 is too old for Vite 8).

**Spec:** `docs/superpowers/specs/2026-12-01-hacs-integration-design.md`

## Global Constraints

- Domain: `nova_poshta_tracker`. Version `0.2.0` in both `package.json` and `manifest.json`.
- `hacs.json`: `{"name": "Nova Poshta Tracker", "homeassistant": "2024.8.0"}`.
- No Python `requirements` in the manifest; HTTP through `async_get_clientsession(hass)`.
- API endpoint `https://api.novaposhta.ua/v2.0/json/`, POST JSON `{apiKey, modelName, calledMethod, methodProperties}`. Wrong key answers `success: false`, `errors: ["API key incorrect"]`.
- Never put the API key, phone numbers or payment data in attributes, logs, titles or test fixtures committed to git. `.env.local` is never read by shipped code and never committed.
- Parcel record keys, exactly: `Number`, `StatusCode`, `Status`, `WarehouseRecipient`, `ScheduledDeliveryDate`, `Sender`, `Description`. Nothing else from the API is exposed, except `Delivered` (bool) added by the integration.
- Delivered codes: `9`, `10`, `11`. Pickup codes: `7`, `8`. Delivered parcels stay listed 24 hours.
- Poll every 15 minutes. Lookback 60 days.
- Card default `max_parcels`: 3. Row trackers keep the current 400 × 160 scene; the `.riv`, view model and status mapping are not changed.
- Dialog and card text in English and Ukrainian.
- Commits are local only. Nothing is pushed, tagged or released; `npm run ha:deploy` (restarts the owner's HA) runs only when the owner says so.
- Deviation from the spec, decided here: the card finds this integration's sensors through `hass.entities[id].platform === "nova_poshta_tracker"` instead of a marker attribute, because an unavailable sensor has no attributes.

## Review Focus

1. **A parcel row with missing, renamed or oddly formatted fields** (row field names are unconfirmed against a real parcel): the parcel is still listed by number and shown as an issue; nothing raises. Pinned in Task 3.
2. **Nova Poshta is unreachable**: the card says so; it does not show "No parcels" or the preview pose. Pinned in Tasks 4 and 6.
3. **The key is revoked later**: Home Assistant asks to reauthenticate; the sensor does not silently report 0. Pinned in Task 4.
4. **More than one page of parcels**: every page is read. Pinned in Task 2.
5. **The same parcel in two connected accounts** (two people in a household): shown once. Pinned in Task 6.

---

## File Structure

```
custom_components/nova_poshta_tracker/
  __init__.py        entry setup/unload, calls frontend registration
  manifest.json
  const.py           DOMAIN, codes, intervals, URLs
  api.py             NovaPoshtaClient + exceptions (HTTP only)
  parcels.py         raw row → parcel record, active filter, sort (pure)
  coordinator.py     NovaPoshtaCoordinator
  sensor.py          NovaPoshtaParcelsSensor
  frontend.py        serve frontend/ and register the module URL
  config_flow.py     user → confirm, reauth
  translations/en.json, uk.json
  frontend/          built by Vite, committed
tests_py/            conftest.py, test_api.py, test_parcels.py, test_init.py, test_config_flow.py
src/
  parcels.ts         Parcel type, collectParcels(), visibleParcels()   (new)
  strings.ts         en/uk card text                                   (new)
  tracker-state.ts   takes a Parcel instead of an entity               (modified)
  tracker-row.ts     <nova-poshta-tracker-row>: one canvas, one Rive   (new, from the card)
  nova-poshta-card.ts  the list card                                   (rewritten)
  nova-poshta-card-editor.ts, types.ts, index.ts                       (modified)
scripts/check-version.mjs (new), scripts/ha-deploy.mjs (rewritten)
.github/workflows/ci.yml, release.yml (new)
```

Removed: `dist/`, `examples/`.

---

### Task 1: Repository reshape, build target, Python tooling

**Files:**
- Create: `custom_components/nova_poshta_tracker/manifest.json`, `custom_components/nova_poshta_tracker/const.py`, `custom_components/nova_poshta_tracker/__init__.py` (docstring only for now), `scripts/check-version.mjs`, `requirements_test.txt`, `pyproject.toml`, `tests_py/__init__.py`, `tests_py/conftest.py`
- Modify: `vite.config.ts`, `package.json`, `hacs.json`, `.gitignore`
- Delete: `dist/`, `examples/`

**Interfaces:**
- Produces: `const.py` names used by every later task:
  `DOMAIN = "nova_poshta_tracker"`, `API_URL`, `KEY_PAGE_URL = "https://new.novaposhta.ua/dashboard/settings/developers"`, `CONF_API_KEY = "api_key"`, `DELIVERED_CODES = frozenset({"9","10","11"})`, `PICKUP_CODES = frozenset({"7","8"})`, `SCAN_INTERVAL = timedelta(minutes=15)`, `LOOKBACK_DAYS = 60`, `DELIVERED_KEEP = timedelta(hours=24)`, `FRONTEND_URL = "/nova_poshta_tracker/frontend"`, `CARD_FILE = "nova-poshta-card.js"`.
- Produces: `npm run build` output in `custom_components/nova_poshta_tracker/frontend/`; `npm run check:version`; `.venv/bin/pytest`.

- [ ] **Step 1:** `manifest.json`: `domain`, `name: "Nova Poshta Tracker"`, `version: "0.2.0"`, `config_flow: true`, `dependencies: ["http", "frontend"]`, `documentation` and `issue_tracker` pointing at `https://github.com/galayder/ha-nova-post-tracker`, `codeowners: ["@galayder"]`, `iot_class: "cloud_polling"`, `integration_type: "service"`, `requirements: []`. Write `const.py` as listed.
- [ ] **Step 2:** `vite.config.ts`: `outDir` → `custom_components/nova_poshta_tracker/frontend`, `sourcemap: false`, keep `emptyOutDir: true`. `package.json`: version `0.2.0`, `module` → the new path, add `"check:version": "node scripts/check-version.mjs"`. `hacs.json` per Global Constraints. `.gitignore`: replace the `dist/` comment with one saying `frontend/` is committed; add `.venv/`, `__pycache__/`, `.pytest_cache/`.
- [ ] **Step 3:** `scripts/check-version.mjs`: exit 1 with a message naming both values when `package.json` `version` ≠ `manifest.json` `version`.
- [ ] **Step 4:** Delete `dist/` and `examples/`. Run `nvm use && npm run build && npm run check:version && npm test`.
  Expected: four files in `frontend/` (`nova-poshta-card.js`, `rive.wasm`, `rive_fallback.wasm`, `nova-poshta-tracker.riv`), no `.map`; version check silent; vitest passes.
- [ ] **Step 5:** `requirements_test.txt`: `pytest-homeassistant-custom-component`. `pyproject.toml`: `[tool.pytest.ini_options]` `asyncio_mode = "auto"`, `testpaths = ["tests_py"]`. `tests_py/conftest.py`: an autouse fixture that requests `enable_custom_integrations`. Run `/opt/homebrew/bin/python3.14 -m venv .venv && .venv/bin/pip install -r requirements_test.txt && .venv/bin/pytest`.
  Expected: "no tests ran", exit code 5.
- [ ] **Step 6:** Commit: `chore: reshape repo into a HACS integration`.

---

### Task 2: API client

**Files:**
- Create: `custom_components/nova_poshta_tracker/api.py`
- Test: `tests_py/test_api.py`

**Interfaces:**
- Produces:
  - `class NovaPoshtaError(Exception)`, `class InvalidApiKey(NovaPoshtaError)`, `class CannotConnect(NovaPoshtaError)`
  - `@dataclass(frozen=True) class Account: ref: str; name: str`
  - `class NovaPoshtaClient: def __init__(self, session: aiohttp.ClientSession, api_key: str)`
  - `async def async_get_account(self) -> Account` — `Counterparty.getCounterparties` with `{"CounterpartyProperty": "Sender", "Page": "1"}`; `ref` = first row's `Ref`, `name` = its `Description`. No rows → `Account(ref=sha256(api_key).hexdigest()[:32], name="")`.
  - `async def async_get_incoming(self, now: datetime) -> list[dict]` — raw rows.

Facts confirmed against the live API: the incoming call succeeds with `{"DateTimeFrom": "dd.mm.YYYY", "DateTimeTo": "dd.mm.YYYY", "Page": "1"}` and answers `{"success": true, "data": [{"result": [...]}], "info": {"totalCount": N}}`. `getCounterparties` returns rows with `Ref` (36-char id) and `Description`.

- [ ] **Step 1: Write failing tests** with `aioclient_mock` (post to `API_URL`):
  - `test_incoming_returns_rows`: body `{"success": True, "data": [{"result": [{"Number": "1"}]}]}` then an empty page → `[{"Number": "1"}]`; the first request's JSON has `modelName == "InternetDocument"`, `calledMethod == "getIncomingDocumentsByPhone"`, `DateTimeFrom` = now − 60 days and `DateTimeTo` = now + 1 day as `dd.mm.YYYY`, `Page == "1"`.
  - `test_incoming_reads_every_page`: page 1 has 100 rows, page 2 has 3, page 3 empty → 103 rows, three requests.
  - `test_incoming_empty_account`: `{"success": True, "data": [{"result": []}]}` → `[]`. Also `"data": []` → `[]`.
  - `test_wrong_key`: `{"success": False, "errors": ["API key incorrect"]}` → `InvalidApiKey`.
  - `test_other_api_error`: `{"success": False, "errors": ["boom"]}` → `CannotConnect`.
  - `test_network_error` (`exc=aiohttp.ClientError`), `test_timeout`, `test_http_500`, `test_not_json` → `CannotConnect`.
  - `test_account`: row `{"Ref": "r"*36, "Description": "Name"}` → `Account("r"*36, "Name")`; no rows → 32-char hex `ref`, `name == ""`.
  - `test_key_not_in_exception_text`: for each raising case, `api_key not in str(err)`.
- [ ] **Step 2:** `.venv/bin/pytest tests_py/test_api.py` → FAIL (module missing).
- [ ] **Step 3: Implement.** One private `_call(model, method, props) -> list` does the POST with a 20 s timeout and the error mapping. Paging stops at the first empty page and raises `CannotConnect` after 20 pages. Any error text containing "API key" (case-insensitive) is `InvalidApiKey`.
- [ ] **Step 4:** `.venv/bin/pytest tests_py/test_api.py` → PASS.
- [ ] **Step 5:** Commit: `feat: Nova Poshta API client`.

---

### Task 3: Parcel records

**Files:**
- Create: `custom_components/nova_poshta_tracker/parcels.py`
- Test: `tests_py/test_parcels.py`

**Interfaces:**
- Produces:
  - `def to_parcel(row: dict) -> dict | None` — `None` when the row has no `Number` or is marked deleted.
  - `def active_parcels(rows: list[dict], now: datetime, first_seen_delivered: dict[str, datetime]) -> list[dict]` — records to show, sorted. `now` is timezone-aware. Mutates `first_seen_delivered` (number → when this run first saw it delivered).
  - `def waiting_count(parcels: list[dict]) -> int` — those with `Delivered` false.

Field mapping (first non-empty source wins; row field names come from two existing integrations and are not confirmed against a real parcel):

| Record key | Row fields, in order |
|---|---|
| `Number` | `Number` |
| `StatusCode` | `TrackingStatusCode`, `StatusCode`, `StateId` |
| `Status` | `TrackingStatusName`, `Status`, `StateName` |
| `WarehouseRecipient` | `RecipientAddressDescription`, `WarehouseRecipient` |
| `ScheduledDeliveryDate` | `ScheduledDeliveryDate`, `ArrivalDateTime` |
| `Sender` | `CounterpartySenderDescription`, `SenderName` |
| `Description` | `CargoDescription` |

Rules: every value is a stripped string (`""` when absent; numbers stringified; dicts and lists ignored). `Delivered = StatusCode in DELIVERED_CODES`. Deleted = `DeletionMark` in `(True, 1, "1", "true")`. Delivery time = `ReceivingDateTime` parsed as `YYYY-MM-DD HH:MM:SS` or `DD.MM.YYYY HH:MM:SS` (Europe/Kyiv), a year below 2000 counting as absent; when absent, `first_seen_delivered[number]`, set to `now` the first time. A delivered parcel is kept while `now - delivery time < DELIVERED_KEEP`. Sort key: `(StatusCode not in PICKUP_CODES, Delivered, ScheduledDeliveryDate or "9999", Number)`.

- [ ] **Step 1: Write failing tests:**
  - `test_maps_fields`: a full row → exactly the eight keys (seven plus `Delivered`), values as mapped.
  - `test_fallback_fields`: a row with only `Number`, `StatusCode`, `Status`, `SenderName`, `ArrivalDateTime` → those values land in the record.
  - `test_never_exposes_other_fields`: row with `PhoneRecipient`, `PhoneSender`, `Cost`, `AfterpaymentOnGoodsCost` → `set(record) == {"Number","StatusCode","Status","WarehouseRecipient","ScheduledDeliveryDate","Sender","Description","Delivered"}`.
  - `test_unknown_shape_still_listed` (Review Focus 1): `{"Number": "204", "Whatever": {"a": 1}, "TrackingStatusCode": None}` → record with `Number == "204"`, `StatusCode == ""`, `Delivered is False`; `active_parcels` returns it without raising.
  - `test_odd_dates_do_not_raise` (Review Focus 1): `ReceivingDateTime` of `"0001-01-01 00:00:00"`, `"garbage"`, `None`, `12345` on a delivered row → kept (first seen now), no exception.
  - `test_skips_deleted_and_numberless`.
  - `test_delivered_kept_24h`: delivered 23 h ago → listed with `Delivered True`; 25 h ago → dropped.
  - `test_delivered_without_time_uses_first_seen`: same `first_seen_delivered` dict across two calls 25 h apart → listed, then dropped.
  - `test_sort_order`: pickup (`7`) before in-transit dated earlier; in-transit by date; delivered last; ties by number.
  - `test_waiting_count`: two waiting, one delivered → 2.
- [ ] **Step 2:** `.venv/bin/pytest tests_py/test_parcels.py` → FAIL.
- [ ] **Step 3: Implement** `parcels.py` as pure functions (no Home Assistant imports beyond `const`).
- [ ] **Step 4:** `.venv/bin/pytest tests_py/test_parcels.py` → PASS.
- [ ] **Step 5:** Commit: `feat: parcel records from account rows`.

---

### Task 4: Coordinator, sensor, entry setup, card serving

**Files:**
- Create: `custom_components/nova_poshta_tracker/coordinator.py`, `sensor.py`, `frontend.py`
- Modify: `custom_components/nova_poshta_tracker/__init__.py`
- Test: `tests_py/test_init.py`

**Interfaces:**
- Consumes: `NovaPoshtaClient`, `InvalidApiKey`, `CannotConnect` (Task 2); `active_parcels`, `waiting_count` (Task 3); `const.py`.
- Produces:
  - Config entry shape (Task 5 creates it): `data = {"api_key": str}`, `unique_id = Account.ref`, `title`.
  - `class NovaPoshtaCoordinator(DataUpdateCoordinator[list[dict]])` — `__init__(hass, entry, client)`; `_async_update_data` returns `active_parcels(...)`; `InvalidApiKey` → `ConfigEntryAuthFailed`; `CannotConnect` → `UpdateFailed`. Logs the sorted set of row field names once at debug level (names only, no values).
  - `entry.runtime_data` = the coordinator.
  - `class NovaPoshtaParcelsSensor(CoordinatorEntity, SensorEntity)` — `unique_id = entry.unique_id`, `has_entity_name = True`, `translation_key = "parcels"`, icon `mdi:package-variant-closed`, `native_value = waiting_count(data)`, `extra_state_attributes = {"parcels": data}`, `_unrecorded_attributes = frozenset({"parcels"})`, device info `(DOMAIN, entry.unique_id)` named by the entry title, `entry_type=SERVICE`.
  - `async def async_register_frontend(hass) -> None` in `frontend.py` — idempotent per Home Assistant run; registers static path `FRONTEND_URL` → the `frontend/` folder with cache headers, and `add_extra_js_url(hass, f"{FRONTEND_URL}/{CARD_FILE}?v={integration version}")`.

- [ ] **Step 1: Write failing tests** (entry built with `MockConfigEntry(domain=DOMAIN, data={"api_key": "k"}, unique_id="ref", title="Nova Poshta")`; patch `NovaPoshtaClient.async_get_incoming`):
  - `test_sensor_lists_parcels`: two waiting rows + one delivered an hour ago → the entry's single sensor has state `"2"` and `attributes["parcels"]` of length 3 in sort order.
  - `test_empty_account`: `[]` → state `"0"`, `attributes["parcels"] == []`.
  - `test_unreachable_makes_sensor_unavailable` (Review Focus 2): first refresh ok, then `CannotConnect`, fire time +15 min → state `"unavailable"`; next success → a number again.
  - `test_revoked_key_starts_reauth` (Review Focus 3): refresh raises `InvalidApiKey` → `hass.config_entries.flow.async_progress()` has one flow with `context["source"] == "reauth"` for this entry; state is not `"0"`.
  - `test_attributes_have_no_secrets`: `"k"` (the key) appears nowhere in `str(state.attributes)`.
  - `test_card_is_served`: with `hass_client`, GET `f"{FRONTEND_URL}/{CARD_FILE}"` → 200.
  - `test_card_module_registered_once`: set up two entries → the module URL (starting `f"{FRONTEND_URL}/{CARD_FILE}?v="`) is present exactly once in the frontend's extra module URLs.
  - `test_unload`: `async_unload` returns True and the sensor becomes unavailable.
- [ ] **Step 2:** `.venv/bin/pytest tests_py/test_init.py` → FAIL.
- [ ] **Step 3: Implement.** `async_setup_entry`: register frontend, build client and coordinator, `async_config_entry_first_refresh()`, forward to `sensor`. `async_unload_entry`: unload platforms. The coordinator keeps the `first_seen_delivered` dict as an instance attribute and passes `dt_util.now()`.
- [ ] **Step 4:** `.venv/bin/pytest tests_py/test_init.py` → PASS.
- [ ] **Step 5:** Commit: `feat: account sensor and bundled card serving`.

---

### Task 5: Setup dialog and translations

**Files:**
- Create: `custom_components/nova_poshta_tracker/config_flow.py`, `translations/en.json`, `translations/uk.json`
- Test: `tests_py/test_config_flow.py`

**Interfaces:**
- Consumes: `NovaPoshtaClient.async_get_account`, `async_get_incoming`, exceptions; `active_parcels`; entry shape from Task 4.
- Produces: steps `user` (field `api_key`, password-type text selector) → `confirm` (no fields) → entry; `reauth` → `reauth_confirm` (field `api_key`). Entry title: `Account.name` or `"Nova Poshta"`.

Exact English copy (`uk.json` carries the same keys in Ukrainian):

- `config.step.user.title`: "Connect your Nova Poshta account"
- `config.step.user.description`: "1. [Open your key page]({key_url}) and sign in.\n2. Create a key, copy it and paste it here.\n\nThe key is stored only in Home Assistant. It gives access to your Nova Poshta account, so treat it like a password."
- `config.step.user.data.api_key`: "API key"
- `config.step.confirm.title`: "Is this your account?"
- `config.step.confirm.description`: "Parcels on their way to you: {count}\n\n{parcels}\n\nNew parcels will show up on their own."
- `config.step.reauth_confirm.title`: "Nova Poshta key no longer works"
- `config.step.reauth_confirm.description`: "[Open your key page]({key_url}), create a new key and paste it here."
- `config.error.invalid_key`: "Nova Poshta did not accept this key."
- `config.error.cannot_connect`: "Could not reach Nova Poshta. Try again."
- `config.abort.already_configured`: "This account is already connected."
- `config.abort.reauth_successful`: "The key was updated."
- `config.abort.wrong_account`: "This key belongs to a different account."
- `entity.sensor.parcels.name`: "Parcels"

`{parcels}`: one line per waiting parcel, `"- {Number}: {Status}"`; empty string when there are none.

- [ ] **Step 1: Write failing tests** (patch the two client methods):
  - `test_happy_path`: user step with a key → form `confirm` whose `description_placeholders` has `count == "2"` and both numbers in `parcels`; submit → `CREATE_ENTRY`, `data == {"api_key": key}`, `result["result"].unique_id == account.ref`, title = account name.
  - `test_empty_account_can_be_added`: no rows → confirm shows `count == "0"`, `parcels == ""`; submit creates the entry.
  - `test_key_is_trimmed`: `"  key \n"` is stored as `"key"`.
  - `test_invalid_key`: `InvalidApiKey` → form `user` with `errors == {"base": "invalid_key"}`; resubmitting a good key proceeds.
  - `test_cannot_connect`: → `errors == {"base": "cannot_connect"}`.
  - `test_duplicate_account`: an entry with the same `unique_id` exists → abort `already_configured`.
  - `test_reauth_updates_key`: start reauth on an entry, submit a new key for the same account → abort `reauth_successful`, `entry.data["api_key"]` is the new key.
  - `test_reauth_other_account`: the new key's account ref differs → abort `wrong_account`, entry data unchanged.
  - `test_translations_have_same_keys`: `en.json` and `uk.json` flatten to the same key set.
- [ ] **Step 2:** `.venv/bin/pytest tests_py/test_config_flow.py` → FAIL.
- [ ] **Step 3: Implement.** `key_url` placeholder = `KEY_PAGE_URL`. The validated key and account are held on the flow instance between `user` and `confirm`.
- [ ] **Step 4:** `.venv/bin/pytest` (whole suite) → PASS.
- [ ] **Step 5:** Commit: `feat: account setup dialog`.

---

### Task 6: Card data: parcels from sensors

**Files:**
- Create: `src/parcels.ts`, `src/strings.ts`
- Modify: `src/types.ts`, `src/tracker-state.ts`, `tests/tracker-state.test.ts`
- Test: `tests/parcels.test.ts`

**Interfaces:**
- Produces:
  - `types.ts`: `HomeAssistant` gains `entities?: Record<string, { platform?: string }>` and `language?: string`; `NovaPoshtaCardConfig` becomes `{ type: string; entity?: string; name?: string; max_parcels?: number }`.
  - `parcels.ts`:
    ```ts
    export interface Parcel { Number: string; StatusCode: string; Status: string; WarehouseRecipient: string;
      ScheduledDeliveryDate: string; Sender: string; Description: string; Delivered: boolean }
    export type ParcelSource = "none" | "unreachable" | "ok";
    export interface ParcelList { source: ParcelSource; parcels: Parcel[] }
    export const PLATFORM = "nova_poshta_tracker";
    export const DEFAULT_MAX_PARCELS = 3;
    export function accountSensors(hass: HomeAssistant): string[];           // entity ids, sorted
    export function collectParcels(hass: HomeAssistant | undefined, entityId?: string): ParcelList;
    export function parcelTitle(parcel: Parcel): string;                     // "Sender · Description" | one of them | "Nova Poshta"
    export function maxParcels(config: { max_parcels?: number }): number;    // integer clamp 1–8, default 3
    ```
  - `tracker-state.ts`: `trackerState(parcel: Parcel | undefined): TrackerState` (undefined → `PREVIEW_STATE`); `isUnavailable` is removed.
  - `strings.ts`: `export function text(hass: HomeAssistant | undefined, key: "empty" | "unreachable" | "more", n?: number): string` — language `uk` → Ukrainian, anything else English. Copy: `empty` "No parcels on the way" / "Посилок у дорозі немає"; `unreachable` "Can't reach Nova Poshta" / "Немає зв'язку з Новою поштою"; `more` "+{n} more" / "ще {n}".

`collectParcels` rules: the sensors are `[entityId]` when given, else `accountSensors(hass)`. `source` is `"none"` when there are no sensors (or the given one is missing from `hass.states`); `"unreachable"` when every sensor's state is `unavailable`/`unknown`; otherwise `"ok"`. Parcels come from each available sensor's `attributes.parcels` (ignored unless an array; items without a string `Number` skipped; missing string fields become `""`), deduplicated by `Number` (first wins), sorted by the same key as Task 3: `(not pickup, Delivered, ScheduledDeliveryDate || "9999", Number)`.

- [ ] **Step 1: Write failing tests** in `tests/parcels.test.ts`:
  - `finds only this integration's sensors` (`hass.entities` with mixed platforms).
  - `no sensors → source "none"`.
  - `all sensors unavailable → source "unreachable"` (Review Focus 2); one of two unavailable → `"ok"` with the other's parcels.
  - `empty account → source "ok", parcels []`.
  - `merges two accounts and shows a shared parcel once` (Review Focus 5).
  - `sorts pickup first, then by date, delivered last`.
  - `given entity limits to that account`.
  - `malformed attribute is ignored`: `parcels` of `"x"`, `null`, `[{}, {Number: 5}, {Number: "1"}]` → only `"1"`, with empty strings for missing fields.
  - `parcelTitle`: both → `"A · B"`; only one; neither → `"Nova Poshta"`.
  - `maxParcels`: undefined → 3; `0` → 1; `50` → 8; `2.7` → 2; `"x"` → 3.
  - `text`: `uk` and `en` variants, `more` with `n = 2`.
  Update `tests/tracker-state.test.ts` to pass parcels (`StatusCode`, `Status`, …) instead of entities; keep every existing status-mapping assertion.
- [ ] **Step 2:** `nvm use && npm test` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `npm test && npm run typecheck` → vitest PASS. Typecheck will fail in `src/nova-poshta-card.ts` until Task 7; that is expected here and nowhere else.
- [ ] **Step 5:** Commit together with Task 7 (the build is only green after it).

---

### Task 7: Card UI: tracker rows and the list card

**Files:**
- Create: `src/tracker-row.ts`
- Modify: `src/nova-poshta-card.ts`, `src/nova-poshta-card-editor.ts`, `src/index.ts`
- Rebuild: `custom_components/nova_poshta_tracker/frontend/`

**Interfaces:**
- Consumes: everything Task 6 produces.
- Produces: custom elements `nova-poshta-card` (unchanged tag), `nova-poshta-card-editor`, `nova-poshta-tracker-row`.

- [ ] **Step 1: `src/tracker-row.ts`.** Move the canvas, Rive lifecycle (`createRive`, `destroyRive`, resize observer, `pixelRatio`), `syncToRive` and the canvas CSS out of the card into `class TrackerRow extends LitElement` with `@property({ attribute: false }) parcel?: Parcel` and `@property({ attribute: false }) themeKey?: unknown` (the card passes `hass.themes` so a theme change re-syncs colours). It renders the row header (`parcelTitle(parcel)` left, `parcel.Number` right; no header when `parcel` is undefined) and the canvas. `syncToRive` uses `trackerState(this.parcel)`. Theme colours are read from the row host and its closest `ha-card` (`this.closest("ha-card")` does not cross the shadow root: pass the card element in as a property `cardElement`).
- [ ] **Step 2: `src/nova-poshta-card.ts`.** The card holds no Rive code. Render inside `<ha-card>`:
  - a card title line only when `config.name` is set;
  - `source "none"` → one `<nova-poshta-tracker-row>` with no parcel (the preview pose);
  - `source "unreachable"` → `<div class="note">` with `text(hass, "unreachable")`;
  - `source "ok"`, no parcels → `<div class="note">` with `text(hass, "empty")`;
  - otherwise the first `maxParcels(config)` parcels as rows, keyed by `Number` with Lit's `repeat` (so a row keeps its Rive instance when the list reorders), then `text(hass, "more", n)` when `n > 0` parcels are left over.
  `setConfig` validates: `entity` and `name` strings when present; `max_parcels` a number when present. `getStubConfig()` returns `{}`. `getCardSize()` returns `1 + 3 × max(1, rows shown)`. `getGridOptions()` returns `{ columns: 12, min_columns: 6 }` (height follows content). `shouldUpdate` for a lone `hass` change: update only when `themes`, `language`, the set of account sensors, or any of the relevant sensors' state objects changed.
- [ ] **Step 3: Editor.** Schema: `entity` with `selector: { entity: { integration: "nova_poshta_tracker", domain: "sensor" } }`, `name` text, `max_parcels` with `selector: { number: { min: 1, max: 8, mode: "box" } }`. Labels: "Account (empty = all connected accounts)", "Title (optional)", "Parcels shown at once". Empty values are removed from the config as today.
- [ ] **Step 4: `src/index.ts`.** Card picker description: "Animated trackers for every Nova Poshta parcel on its way to you." Keep the double-registration guards.
- [ ] **Step 5:** `npm test && npm run build` → typecheck, vitest and build all pass; `frontend/` regenerated.
- [ ] **Step 6: Look at it.** Serve a throwaway HTML page from the scratchpad directory that imports the built `nova-poshta-card.js`, defines a stub `ha-card`, and mounts four cards with fake `hass` objects: preview (no sensors), empty account, unreachable, and five parcels (one at pickup, one delivered, three in transit). Check in a browser: preview pose; the two notes; three animated rows plus "+2 more"; pickup row first and pulsing; no console errors; rows resize with the window.
- [ ] **Step 7:** Commit Tasks 6 and 7: `feat: card lists every parcel of the connected accounts`.

---

### Task 8: Deploy script, README, CI

**Files:**
- Modify: `scripts/ha-deploy.mjs`, `README.md`, `package.json` (description, keywords if needed)
- Create: `.github/workflows/ci.yml`, `.github/workflows/release.yml`

- [ ] **Step 1: `scripts/ha-deploy.mjs`.** Keep `HA_HOST`/`HA_SSH_KEY`, the SSH helper, the config backup-and-`ha core check` safety and the wait-until-up loop. Change: tar `custom_components/nova_poshta_tracker` (excluding `__pycache__`, `.DS_Store`) into `/config/custom_components/`; replace `withModuleUrl` with `withoutModuleUrl(config)` that removes any `/local/nova-poshta-card/nova-poshta-card.js…` line from `extra_module_url` (and the then-empty `extra_module_url:`/`frontend:` keys it created); remove `/config/www/nova-poshta-card`; always restart Core (Python changed). Final message tells the user to add the integration and the card. Do not run it in this task.
- [ ] **Step 2: `README.md`.** Replace sections "What you need", "1. Add the parcel sensor", "2. Install the card", "3. Add it to a dashboard" with:
  1. **Install**: the HACS badge linking `https://my.home-assistant.io/redirect/hacs_repository/?owner=galayder&repository=ha-nova-post-tracker&category=integration`, then "restart Home Assistant".
  2. **Connect your account**: the badge linking `https://my.home-assistant.io/redirect/config_flow_start/?domain=nova_poshta_tracker`; where the key comes from; one plain paragraph on what the key gives access to and that it stays in Home Assistant; "reload the browser once".
  3. **Add the card**: picker name, YAML `type: custom:nova-poshta-card`, options table (`entity`, `name`, `max_parcels`).
  4. **The sensor**: state, the `parcels` attribute and its keys, a two-line automation trigger example (`numeric_state` above 0).
  Keep "How statuses are shown", the unofficial notice and License. Update Development (commands incl. `.venv/bin/pytest`, new `ha:deploy` behaviour) and the Layout table. Remove every mention of `dist/`, `/config/www`, the REST sensor and dashboard resources.
- [ ] **Step 3: `.github/workflows/ci.yml`** on push and pull_request, three jobs: `validate` (`home-assistant/actions/hassfest@master`; `hacs/action@main` with `category: integration`, `ignore: brands`); `python` (setup-python 3.14, `pip install -r requirements_test.txt`, `pytest`); `frontend` (setup-node from `.nvmrc`, `npm ci`, `npm run check:version`, `npm test`, `npm run build`, `git diff --exit-code custom_components/nova_poshta_tracker/frontend`).
- [ ] **Step 4: `.github/workflows/release.yml`** on tag `v*`: fail unless the tag equals `v` + `manifest.json` version, then `gh release create "$GITHUB_REF_NAME" --generate-notes`.
- [ ] **Step 5: Verify.** `nvm use && npm run check:version && npm test && npm run build && git status --short custom_components/nova_poshta_tracker/frontend` (second build leaves no diff once committed) and `.venv/bin/pytest`. Run a real end-to-end read without Home Assistant: a scratchpad script that loads the key from `.env.local`, calls `NovaPoshtaClient.async_get_account()` and `async_get_incoming()` with a plain `aiohttp` session, and prints only the row count and row field names.
  Expected: an account ref, 0 rows today.
- [ ] **Step 6:** Commit: `docs: one-click install; ci: validation and release`.

---

## After the plan (owner's decisions, not tasks)

- `npm run ha:deploy` to the owner's Home Assistant, add the integration through the dialog with the real key, add the card, confirm the "No parcels on the way" state.
- When a parcel is next on its way: enable debug logging for `custom_components.nova_poshta_tracker`, read the logged row field names, and correct the mapping table in `parcels.py` if they differ.
- Push to `galayder/ha-nova-post-tracker`, tag `v0.2.0`, then the `hacs/default` submission (which needs repository description, topics and a brand icon).
