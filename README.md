# Nova Poshta Tracker

An animated parcel tracker card for [Home Assistant](https://www.home-assistant.io/) dashboards. It follows one Nova Poshta parcel from "created" to "delivered": a van rides a four-stop track, the stops fill in as the parcel moves, and the van pulses while the parcel waits for you at the branch or postomat.

The animation is a [Rive](https://rive.app/) file; the card is a small Lit element that feeds it the parcel's status.

> Unofficial. Not affiliated with or endorsed by Nova Poshta.

## What you need

- Home Assistant 2024.8 or newer.
- A sensor whose state is the parcel's `StatusCode` (see below).

## 1. Add the parcel sensor

Paste this into `configuration.yaml` and fill in the three placeholders (the same snippet is in [examples/nova-poshta-sensor.yaml](examples/nova-poshta-sensor.yaml)). Then restart Home Assistant.

```yaml
sensor:
  - platform: rest
    name: Nova Poshta parcel
    unique_id: nova_poshta_parcel
    resource: https://api.novaposhta.ua/v2.0/json/
    method: POST
    headers:
      Content-Type: application/json
    payload: >-
      {"apiKey": "YOUR_API_KEY",
       "modelName": "TrackingDocument",
       "calledMethod": "getStatusDocuments",
       "methodProperties": {"Documents": [
         {"DocumentNumber": "DOCUMENT_NUMBER", "Phone": "RECIPIENT_PHONE"}]}}
    value_template: "{{ value_json.data[0].StatusCode }}"
    json_attributes_path: "$.data[0]"
    json_attributes:
      - Status
      - WarehouseRecipient
      - ScheduledDeliveryDate
      - Number
    scan_interval: 900
    timeout: 20
```

| Placeholder | What to put there |
|---|---|
| `YOUR_API_KEY` | Your key from the Nova Poshta business cabinet (Settings → Security). |
| `DOCUMENT_NUMBER` | The parcel's tracking number (ТТН). |
| `RECIPIENT_PHONE` | The sender's or recipient's phone, e.g. `380501234567`. The API returns fuller details when it matches; `""` also works. |

The sensor's state is the numeric status code; `Status`, `WarehouseRecipient`, `ScheduledDeliveryDate` and `Number` become its attributes.

## 2. Install the card

Copy everything in `dist/` to `/config/www/nova-poshta-card/` on your Home Assistant, then add a dashboard resource (Settings → Dashboards → ⋮ → Resources):

- URL: `/local/nova-poshta-card/nova-poshta-card.js`
- Type: JavaScript module

The `.riv` and `.wasm` files must stay next to `nova-poshta-card.js`: the card loads them from its own folder.

## 3. Add it to a dashboard

Pick "Nova Poshta Tracker" in the card picker, or write the YAML:

```yaml
type: custom:nova-poshta-card
entity: sensor.nova_poshta_parcel
name: My parcel
```

| Option | Required | Description |
|---|---|---|
| `entity` | no | The parcel sensor. Without one, or while it is unavailable, the card shows a preview. |
| `name` | no | Title above the tracker. Defaults to the entity's name. |

## How statuses are shown

| `StatusCode` | Stage | Track |
|---|---|---|
| 1 | Created | 15% |
| 4, 5, 6, 41, 101 | In transit | 55% |
| 7, 8 | Arrived at the branch or postomat (pulses) | 90% |
| 9, 10, 11 | Delivered | 100% |
| anything else | Issue: a warning badge replaces the van | 0% |

The first line is the sensor's `Status` text. The second line is the scheduled delivery date and the recipient's branch; once the parcel has arrived, the branch comes first.

## Development

Needs Node 24 (`nvm use`) and, for the animation, the [Rive CLI](https://rive.app/docs).

```bash
npm install
npm test           # the status mapping
npm run build      # dist/nova-poshta-card.js plus the .riv and .wasm files
npm run rive:build # rebuild the .riv after editing the scene
npm run ha:deploy  # build, copy to a Home Assistant OS over SSH and register it
```

`npm run ha:deploy` uses the Terminal & SSH app with key login. It copies `dist/` to `/config/www/nova-poshta-card/`, adds the bundle to `frontend: extra_module_url` in `configuration.yaml` (so no dashboard resource is needed) and restarts Core when the build changed. Set `HA_HOST` and `HA_SSH_KEY` if yours differ from the defaults in [scripts/ha-deploy.mjs](scripts/ha-deploy.mjs).

### Layout

| Path | What it is |
|---|---|
| `rives/source/nova-poshta-tracker/nova-poshta-tracker.rml` | The scene: artboard `ParcelTracker`, state machine `TrackerSM`, view model `ParcelTrackerVM`. Declarative RML, no scripts. |
| `rives/compiled/nova-poshta-tracker.riv` | The built animation the bundle ships. |
| `src/nova-poshta-card.ts` | The card. |
| `src/tracker-state.ts` | Entity state and attributes → view model values. |
| `src/nova-poshta-card-editor.ts` | The visual editor. |

### The view model

The card drives the animation only through `ParcelTrackerVM`:

| Property | Type | Meaning |
|---|---|---|
| `stage` | Number | 0 created, 1 in transit, 2 arrived, 3 delivered, 4 issue |
| `progress` | Number | 0–100: where the van is and how much of the track is red |
| `statusLabel` | String | The first text line |
| `etaLabel` | String | The second text line |
| `isArrived` | Boolean | Plays the attention pulse |
| `textColor`, `secondaryTextColor`, `trackColor` | Color | Taken from the dashboard theme, so the card follows light and dark themes |

## License

[MIT](LICENSE). The embedded Roboto font is licensed under the Apache License 2.0.
