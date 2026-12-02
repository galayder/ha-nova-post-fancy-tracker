"""Constants for the Nova Post Fancy Tracker integration."""

from datetime import timedelta

DOMAIN = "nova_post_fancy_tracker"

API_URL = "https://api.novaposhta.ua/v2.0/json/"
KEY_PAGE_URL = "https://new.novaposhta.ua/dashboard/settings/developers"

CONF_API_KEY = "api_key"

# Nova Poshta `StatusCode` values.
DELIVERED_CODES = frozenset({"9", "10", "11"})
PICKUP_CODES = frozenset({"7", "8"})

SCAN_INTERVAL = timedelta(minutes=15)
LOOKBACK_DAYS = 60
# A delivered parcel stays in the list this long.
DELIVERED_KEEP = timedelta(hours=24)

# Where the bundled card is served from.
FRONTEND_URL = "/nova_post_fancy_tracker/frontend"
CARD_FILE = "nova-poshta-card.js"
