import type { Direction } from "./parcels";
import type { HomeAssistant } from "./types";

const STRINGS = {
  en: {
    incoming: "Incoming",
    outgoing: "Outgoing",
    empty: "No parcels on the way",
    emptyOutgoing: "No parcels sent",
    unreachable: "Can't reach Nova Poshta",
    hintCreated: "Waiting for the sender to hand the parcel over",
    hintCreatedOutgoing: "Hand the parcel over at a branch or a parcel locker",
    hintIssue: "Check the details in the Nova Poshta app",
    more: "+{n} more",
    refresh: "Refresh",
    updated: "Updated {n}",
  },
  uk: {
    incoming: "Вхідні",
    outgoing: "Вихідні",
    empty: "Посилок у дорозі немає",
    emptyOutgoing: "Відправлень немає",
    unreachable: "Немає зв'язку з Новою поштою",
    hintCreated: "Очікує, поки відправник передасть посилку",
    hintCreatedOutgoing: "Передайте посилку у відділення або поштомат",
    hintIssue: "Перевірте деталі в застосунку Нової пошти",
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

/** A tab's text: its name and, unless it is empty, how many parcels it holds. */
export function tabLabel(hass: HomeAssistant | undefined, tab: Direction, count: number): string {
  return count > 0 ? `${text(hass, tab)} · ${count}` : text(hass, tab);
}
