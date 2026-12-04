# Nova Post Fancy Tracker

Your Nova Poshta parcels on a [Home Assistant](https://www.home-assistant.io/) dashboard. Connect your account once and every parcel on its way to you shows up on its own, each on its own Nova Poshta locker door: graphite, with the white arrow mark, the sender and the tracking number. A van rides a four-stop track from "created" to "delivered", the stops light up red as the parcel moves, and the van pulses while the parcel waits for you at the branch or postomat.

One install brings both parts: an integration that reads your account's parcels, and the dashboard card that draws them. The doors are a [Rive](https://rive.app/) animation, all vector, so they stay sharp at any size and look the same on light and dark dashboards.

> Unofficial. Not affiliated with or endorsed by Nova Poshta.

## What you need

- Home Assistant 2024.11 or newer with [HACS](https://hacs.xyz/).
- A Nova Poshta account (the one your parcels arrive on).

## 1. Install

[![Open your Home Assistant instance and open this repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=galayder&repository=ha-nova-post-fancy-tracker&category=integration)

Click the button, choose **Download**, then restart Home Assistant.

If the button does not work for you: HACS → ⋮ → Custom repositories, add `https://github.com/galayder/ha-nova-post-fancy-tracker` with the type **Integration**, then download "Nova Post Fancy Tracker".

## 2. Connect your account

[![Open your Home Assistant instance and start setting up a new integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=nova_post_fancy_tracker)

1. Click the button (or Settings → Devices & services → Add integration → "Nova Post Fancy Tracker").
2. The dialog links to your [Nova Poshta key page](https://new.novaposhta.ua/dashboard/settings/developers). Sign in there, create a key and copy it.
3. Paste the key. The dialog shows the parcels that are on their way to you right now; confirm.
4. Reload the browser once, so it picks up the card.

About the key: it gives access to your Nova Poshta account, so treat it like a password. It is stored only in your Home Assistant and is sent only to Nova Poshta. If it ever stops working, Home Assistant asks you for a new one.

You can connect several accounts (one per person in the household) by repeating this step.

## 3. Add the card

Edit a dashboard, **Add card**, pick "Nova Post Fancy Tracker". Or in YAML:

```yaml
type: custom:nova-poshta-card
```

That is all: the card lists the parcels of every connected account in two tabs, **Incoming** (on their way to you, the one waiting for pickup first) and **Outgoing** (the ones you sent). A tab with more than one parcel shows the first whole and the top of the second; scroll it (drag or wheel) for the rest; a soft shade marks the edge where there is more to see, a thin scroll bar shows while it moves, and switching tabs starts again from the top. Parcels appear when Nova Poshta knows about them and leave a day after delivery; a door fades in and rises into place when its parcel is new to the list, the first one after "no parcels" included. There is no dashboard resource to register.

| Option | Required | Description |
|---|---|---|
| `entity` | no | One account's parcels sensor. Without it the card shows all connected accounts. |
| `name` | no | A title above the parcels. |
| `max_parcels` | no | How many parcels a tab draws at once, 1–8 (default 3). The rest are summed up as "+N more". |

### The compact card

For a dashboard where the tracker is too big, there is a second card, "Nova Post Fancy Tracker (compact)":

```yaml
type: custom:nova-poshta-compact-card
```

It is one line of a card, 64 pixels high (plus the title, if you give it a `name`) however many parcels there are: the parcel the tracker would list first (the one waiting for pickup, otherwise the next expected; an outgoing one when nothing is coming), its stage in a word, where and when, and the number of parcels in all. A thin red line along its bottom edge shows how far the parcel has come. Tap it (or press Enter on it) and the tracker itself opens in a popup over the dashboard, with its tabs, doors and refresh button, on the tab of the parcel the card shows; Escape, the × or a tap outside closes it.

It takes the same options as the tracker: `entity`, `name`, and `max_parcels` for the tracker in the popup.

## The sensor

Each account gets one sensor, e.g. `sensor.<account name>_parcels`.

- **State**: how many parcels are on their way or waiting for you (delivered ones are not counted).
- **Attribute `parcels`**: the list the card draws, including parcels delivered within the last day. Each item has `Number`, `StatusCode`, `Status`, `WarehouseRecipient`, `ScheduledDeliveryDate`, `Sender`, `Description` and `Delivered`. Phone numbers, names of recipients and payment data are never exposed.
- **Attribute `outgoing`**: the parcels the account sent, in the same shape plus `Recipient` (the name of the person or company it goes to; never a phone). They are not counted in the state.

It is refreshed every 15 minutes. The refresh button at the bottom of the card asks Nova Poshta right away (it calls `homeassistant.update_entity` on the sensor, which you can also do from an automation). An automation can start from it:

```yaml
trigger:
  - platform: numeric_state
    entity_id: sensor.olena_parcels
    above: 0
```

Which parcels are found. Incoming: those sent to your account's phone number, and waybills you created yourself that are addressed to you. Outgoing: those sent from your account's phone number, and the other waybills you created yourself (the most recent 500 of them: that list is rate-limited).

## How statuses are shown

| `StatusCode` | Stage | Track |
|---|---|---|
| 1 | Created | 15% |
| 4, 5, 6, 41, 101 | In transit | 55% |
| 7, 8 | Arrived at the branch or postomat (pulses) | 90% |
| 9, 10, 11 | Delivered | 100% |
| anything else | Issue: a warning badge replaces the van | 0% |

The header is the sender and what is inside (a private sender is shown by name, not as "Приватна особа"); on the Outgoing tab it is the recipient. The first line is Nova Poshta's status text, as it sends it (Ukrainian). The second line is the expected date and the branch or postomat; once the parcel has arrived, the place comes first.

## Development

Needs Node 24 (`nvm use`), Python 3.13 or newer and, for the animation, the [Rive CLI](https://rive.app/docs).

```bash
npm install
npm test            # the card: parcel collection, status mapping
npm run build       # typecheck, then build the card into custom_components/nova_post_fancy_tracker/frontend/
npm run rive:preview  # the whole card in the Rive previewer, with sample parcels; rebuilds as you edit the scene
npm run rive:build  # publish the .riv once the scene looks right in the previewer

python3 -m venv .venv && . .venv/bin/activate && scripts/test-deps.sh
pytest              # the integration: API client, parcels, sensor, setup dialog

npm run ha:deploy   # build, copy the integration to a Home Assistant OS over SSH, restart it
npm run ha:clean    # remove that copy again, to install from HACS like a user
```

The built card in `custom_components/nova_post_fancy_tracker/frontend/` is committed: HACS installs the integration folder exactly as it is in the repository. Run `npm run build` and commit the result whenever `src/` or the `.riv` changes; CI fails if it is stale. The version lives in both `package.json` and `manifest.json` (`npm run check:version`).

`npm run ha:deploy` and `ha:clean` use the Terminal & SSH app with key login. Set `HA_HOST` and `HA_SSH_KEY` if yours differ from the defaults in [scripts/ha-deploy.mjs](scripts/ha-deploy.mjs).

A release is a `vX.Y.Z` tag matching the version; the release workflow publishes it and HACS offers it as an update.

### Layout

| Path | What it is |
|---|---|
| `custom_components/nova_post_fancy_tracker/api.py` | The Nova Poshta API calls. |
| `custom_components/nova_post_fancy_tracker/parcels.py` | Tracking rows → the parcel records the sensor exposes; which parcels are listed. |
| `custom_components/nova_post_fancy_tracker/coordinator.py`, `sensor.py` | Polling and the parcels sensor. |
| `custom_components/nova_post_fancy_tracker/config_flow.py` | The setup dialog. |
| `custom_components/nova_post_fancy_tracker/frontend.py` | Serves the card and loads it on every dashboard. |
| `custom_components/nova_post_fancy_tracker/frontend/` | The built card (generated). |
| `src/nova-poshta-card.ts` | The card: title, canvas, "+N more", footer. |
| `src/nova-poshta-compact-card.ts`, `src/compact-card-styles.ts`, `src/popup.ts` | The compact card: its canvas, the popup that holds the tracker, its styles, and what counts as a click outside the popup. |
| `src/brief.ts`, `src/brief-scene.ts` | What the compact card says (one parcel, the total), and its Rive scene on the canvas. |
| `src/card-config.ts` | The check of a card's YAML, shared by the cards. |
| `src/card-scene.ts` | The Rive scene on the canvas: feeds its view model, reports the selected tab. |
| `src/card-layout.ts` | The scene's heights, for sizing the canvas. |
| `src/doors.ts` | The doors a tab shows: its parcels, or one door with a message. |
| `src/parcels.ts` | Reads the parcels from the integration's sensors. |
| `src/tracker-state.ts` | A parcel → the view model values of its door. |
| `src/nova-poshta-card-editor.ts` | The visual editor. |
| `rives/source/nova-poshta-tracker/nova-poshta-tracker.rml` | The scene. Artboard `ParcelCard` (state machine `CardSM`, view model `ParcelCardVM`): the tabs and the lists of doors. Artboard `ParcelTracker` (`TrackerSM`, `ParcelTrackerVM`): one door. Artboard `ParcelBrief` (`BriefSM`, `ParcelBriefVM`): the compact card. Sample parcels for the previewer. Declarative RML, no scripts. |
| `rives/compiled/nova-poshta-tracker.riv` | The built animation the bundle ships. |
| `custom_components/nova_post_fancy_tracker/brand/` | The integration's icon, drawn by `scripts/brand-icon.py`: the mark's four arrows as solid red blocks, standing, in the pictures' isometric view. |

### The view models

The card drives the scene only through `ParcelCardVM`:

| Property | Type | Meaning |
|---|---|---|
| `incoming`, `outgoing` | List | One `ParcelTrackerVM` item per door of the tab |
| `tab` | Number | 0 incoming, 1 outgoing. A click on a tab writes it inside the scene, where the red indicator slides to that tab; the card reads it to size the canvas |
| `incomingLabel`, `outgoingLabel` | String | The tab texts, with the number of parcels |
| `cornerRadius` | Number | The tab bar's corner radius |
| `incomingScroll`, `outgoingScroll` | Number | How far each list is scrolled. The scene keeps them; a click on a tab writes 0 to both, so a tab always opens at its top |
| `incomingScrollPercent`, `outgoingScrollPercent` | Number | Written by the scene: how far through each list it is, 0–1. With the scroll offset it decides the shades: one at the top once the list has left its top, one at the bottom while there is more below |
| `incomingScrolling`, `outgoingScrolling` | Boolean | Written by the scene while a list moves: its scroll bar shows, and fades when the list stops |

The compact card is a `ParcelBriefVM`:

| Property | Type | Meaning |
|---|---|---|
| `title`, `status` | String | Line one: who the parcel is from (or going to) and what it is; its stage in a word |
| `detail`, `total` | String | Line two: where and when; the number of parcels ("3 parcels") |
| `stage` | Number | The parcel's stage; 4 (needs attention) turns the status red |
| `progress` | Number | 0–100: how much of the line along the bottom edge is red |
| `cornerRadius` | Number | The card's corner radius |

Each door is a `ParcelTrackerVM`:

| Property | Type | Meaning |
|---|---|---|
| `title` | String | The header line: sender (or recipient) · contents, upper-cased by the card |
| `number` | String | The tracking number, top right, grouped by the card: `20 4500 0000 0001` |
| `stage` | Number | Which view the door shows. 0 created and 4 issue: the parcel with a line of advice, no track. 1 in transit, 2 arrived, 3 delivered: the track. 5 idle (the "no parcels" door): the two text lines alone, no header row and no track |
| `progress` | Number | 0–100 along the track: where the truck is, how much of the line is red, which of the three stops are lit |
| `place` | Number | What stands at the end of the track, in place of a fourth stop: 0 a branch, 1 a parcel locker, 2 a house (delivery to an address, and the courier's van rides the track instead of the truck) |
| `hint` | String | The advice beside the parcel in the created and issue views |
| `statusLabel` | String | The first text line |
| `etaLabel` | String | The second text line |
| `isArrived` | Boolean | Plays the attention pulse |
| `cornerRadius` | Number | The door's corner radius: the card passes its own |

The scene is written by hand in RML. Everything is vector: the arrow mark's paths are generated from the logo SVG by `scripts/svg-path-to-rml.py`, the pictures (truck, courier's van, branch, parcel locker, house, parcel) are small 3D box models drawn in an isometric view by `scripts/art-to-rml.py` (edit the script and run it with `--write`); the script also writes the `Sway` animation, which turns the truck and the van a few degrees to and fro by moving each corner, and the corners of the parcel's folding flaps and tape in its packing loop, and soft shadows and glows are `Feather` paints.

Everything is arranged by layout boxes, and the scene is laid out in CSS pixels: the card artboard is as wide and as tall as the canvas, a door is as wide as the card and 152 high (74 for the "no parcels" door, which has neither the header row nor the track), and the track, its stops and the truck's position are fractions of the door's width. The card gives the canvas the height `src/card-layout.ts` works out: one door is shown whole; of more, the first is whole and a fifth of the second shows, and the scene scrolls to the rest (drag or wheel).

What Nova Poshta's status code puts on a door (`src/tracker-state.ts`):

| Code | Door |
|---|---|
| 1 | Created: an hourglass, a line of advice, and the parcel packed once (its flaps fold shut, the tape and the waybill go on) |
| 4, 41 | Truck leaving the first stop (the sender's city) |
| 5 | Truck halfway (on the road) |
| 6 | Truck past the third stop (the recipient's city) |
| 101 | The courier's van near the end, a house there |
| 7 | Line full, the branch lit and pulsing |
| 8 | Line full, the parcel locker lit and pulsing; a cell opens once, takes the parcel, and a green check pops up |
| 9, 10, 11 | Line full, the place with a check |
| anything else | Needs attention: a line of advice and the parcel with a warning |

Before the parcel arrives, the place is a parcel locker when the destination's name says so ("Поштомат №…"), otherwise a branch.

## License

[MIT](LICENSE). The embedded Roboto font is licensed under the Apache License 2.0. The Nova Poshta name and arrow mark are trademarks of their owner and are used here only to identify the service.
