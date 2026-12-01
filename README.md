# Nova Poshta Tracker

Your Nova Poshta parcels on a [Home Assistant](https://www.home-assistant.io/) dashboard. Connect your account once and every parcel on its way to you shows up on its own, each on its own Nova Poshta locker door: graphite, with the white arrow mark, the sender and the tracking number. A van rides a four-stop track from "created" to "delivered", the stops light up red as the parcel moves, and the van pulses while the parcel waits for you at the branch or postomat.

One install brings both parts: an integration that reads your account's parcels, and the dashboard card that draws them. The doors are a [Rive](https://rive.app/) animation, all vector, so they stay sharp at any size and look the same on light and dark dashboards.

> Unofficial. Not affiliated with or endorsed by Nova Poshta.

## What you need

- Home Assistant 2024.11 or newer with [HACS](https://hacs.xyz/).
- A Nova Poshta account (the one your parcels arrive on).

## 1. Install

[![Open your Home Assistant instance and open this repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=galayder&repository=ha-nova-post-tracker&category=integration)

Click the button, choose **Download**, then restart Home Assistant.

If the button does not work for you: HACS → ⋮ → Custom repositories, add `https://github.com/galayder/ha-nova-post-tracker` with the type **Integration**, then download "Nova Poshta Tracker".

## 2. Connect your account

[![Open your Home Assistant instance and start setting up a new integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=nova_poshta_tracker)

1. Click the button (or Settings → Devices & services → Add integration → "Nova Poshta Tracker").
2. The dialog links to your [Nova Poshta key page](https://new.novaposhta.ua/dashboard/settings/developers). Sign in there, create a key and copy it.
3. Paste the key. The dialog shows the parcels that are on their way to you right now; confirm.
4. Reload the browser once, so it picks up the card.

About the key: it gives access to your Nova Poshta account, so treat it like a password. It is stored only in your Home Assistant and is sent only to Nova Poshta. If it ever stops working, Home Assistant asks you for a new one.

You can connect several accounts (one per person in the household) by repeating this step.

## 3. Add the card

Edit a dashboard, **Add card**, pick "Nova Poshta Tracker". Or in YAML:

```yaml
type: custom:nova-poshta-card
```

That is all: the card lists every parcel of every connected account, the one waiting for pickup first. Parcels appear when Nova Poshta knows about them and leave a day after delivery. There is no dashboard resource to register.

| Option | Required | Description |
|---|---|---|
| `entity` | no | One account's parcels sensor. Without it the card shows all connected accounts. |
| `name` | no | A title above the parcels. |
| `max_parcels` | no | How many parcels are drawn at once, 1–8 (default 3). The rest are summed up as "+N more". |

## The sensor

Each account gets one sensor, e.g. `sensor.<account name>_parcels`.

- **State**: how many parcels are on their way or waiting for you (delivered ones are not counted).
- **Attribute `parcels`**: the list the card draws, including parcels delivered within the last day. Each item has `Number`, `StatusCode`, `Status`, `WarehouseRecipient`, `ScheduledDeliveryDate`, `Sender`, `Description` and `Delivered`. Phone numbers, names of recipients and payment data are never exposed.

It is refreshed every 15 minutes. The refresh button at the bottom of the card asks Nova Poshta right away (it calls `homeassistant.update_entity` on the sensor, which you can also do from an automation). An automation can start from it:

```yaml
trigger:
  - platform: numeric_state
    entity_id: sensor.olena_parcels
    above: 0
```

Which parcels are found: those sent to your account's phone number, and waybills you created yourself that are addressed to you.

## How statuses are shown

| `StatusCode` | Stage | Track |
|---|---|---|
| 1 | Created | 15% |
| 4, 5, 6, 41, 101 | In transit | 55% |
| 7, 8 | Arrived at the branch or postomat (pulses) | 90% |
| 9, 10, 11 | Delivered | 100% |
| anything else | Issue: a warning badge replaces the van | 0% |

The header is the sender and what is inside (a private sender is shown by name, not as "Приватна особа"). The first line is Nova Poshta's status text, as it sends it (Ukrainian). The second line is the expected date and the branch or postomat; once the parcel has arrived, the place comes first.

## Development

Needs Node 24 (`nvm use`), Python 3.13 or newer and, for the animation, the [Rive CLI](https://rive.app/docs).

```bash
npm install
npm test            # the card: parcel collection, status mapping
npm run build       # typecheck, then build the card into custom_components/nova_poshta_tracker/frontend/
npm run rive:build  # rebuild the .riv after editing the scene

python3 -m venv .venv && . .venv/bin/activate && scripts/test-deps.sh
pytest              # the integration: API client, parcels, sensor, setup dialog

npm run ha:deploy   # build, copy the integration to a Home Assistant OS over SSH, restart it
npm run ha:clean    # remove that copy again, to install from HACS like a user
```

The built card in `custom_components/nova_poshta_tracker/frontend/` is committed: HACS installs the integration folder exactly as it is in the repository. Run `npm run build` and commit the result whenever `src/` or the `.riv` changes; CI fails if it is stale. The version lives in both `package.json` and `manifest.json` (`npm run check:version`).

`npm run ha:deploy` and `ha:clean` use the Terminal & SSH app with key login. Set `HA_HOST` and `HA_SSH_KEY` if yours differ from the defaults in [scripts/ha-deploy.mjs](scripts/ha-deploy.mjs).

A release is a `vX.Y.Z` tag matching the version; the release workflow publishes it and HACS offers it as an update.

### Layout

| Path | What it is |
|---|---|
| `custom_components/nova_poshta_tracker/api.py` | The Nova Poshta API calls. |
| `custom_components/nova_poshta_tracker/parcels.py` | Tracking rows → the parcel records the sensor exposes; which parcels are listed. |
| `custom_components/nova_poshta_tracker/coordinator.py`, `sensor.py` | Polling and the parcels sensor. |
| `custom_components/nova_poshta_tracker/config_flow.py` | The setup dialog. |
| `custom_components/nova_poshta_tracker/frontend.py` | Serves the card and loads it on every dashboard. |
| `custom_components/nova_poshta_tracker/frontend/` | The built card (generated). |
| `src/nova-poshta-card.ts` | The card: the list of parcels. |
| `src/tracker-row.ts` | One parcel: the Rive locker door. |
| `src/parcels.ts` | Reads the parcels from the integration's sensors. |
| `src/tracker-state.ts` | A parcel → view model values. |
| `src/nova-poshta-card-editor.ts` | The visual editor. |
| `rives/source/nova-poshta-tracker/nova-poshta-tracker.rml` | The scene: artboard `ParcelTracker`, state machine `TrackerSM`, view model `ParcelTrackerVM`. Declarative RML, no scripts. |
| `rives/compiled/nova-poshta-tracker.riv` | The built animation the bundle ships. |

### The view model

The card drives the animation only through `ParcelTrackerVM`:

| Property | Type | Meaning |
|---|---|---|
| `title` | String | The header line: sender · contents, upper-cased by the card |
| `number` | String | The tracking number, top right |
| `stage` | Number | 0 created, 1 in transit, 2 arrived, 3 delivered, 4 issue, 5 idle (the "no parcels" door) |
| `progress` | Number | 0–100: where the van is and how much of the track is red |
| `statusLabel` | String | The first text line |
| `etaLabel` | String | The second text line |
| `isArrived` | Boolean | Plays the attention pulse |

The scene is written by hand in RML. Everything is vector: the arrow mark's paths are generated from the logo SVG by `scripts/svg-path-to-rml.py`, soft shadows and glows are `Feather` paints, and the door's header and text lines are arranged by layout boxes.

## License

[MIT](LICENSE). The embedded Roboto font is licensed under the Apache License 2.0. The Nova Poshta name and arrow mark are trademarks of their owner and are used here only to identify the service.
