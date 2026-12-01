import type { HomeAssistant } from "./types";

const STRINGS = {
  en: {
    empty: "No parcels on the way",
    unreachable: "Can't reach Nova Poshta",
    more: "+{n} more",
    refresh: "Refresh",
    updated: "Updated {n}",
  },
  uk: {
    empty: "Посилок у дорозі немає",
    unreachable: "Немає зв'язку з Новою поштою",
    more: "ще {n}",
    refresh: "Оновити",
    updated: "Оновлено о {n}",
  },
};

export type StringKey = keyof typeof STRINGS.en;

/** The card's own text: Ukrainian for a Ukrainian interface, English otherwise. `n` fills `{n}`. */
export function text(hass: HomeAssistant | undefined, key: StringKey, n?: number | string): string {
  const strings = hass?.language?.toLowerCase().startsWith("uk") ? STRINGS.uk : STRINGS.en;
  return strings[key].replace("{n}", String(n ?? ""));
}
