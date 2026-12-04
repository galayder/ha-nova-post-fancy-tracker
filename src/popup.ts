/**
 * Whether a click in the popup was on its backdrop. A `<dialog>` is the target
 * of a click on its backdrop, and also of a drag that began on what it holds
 * and ended outside, so the press has to have been on the dialog too.
 */
export function isBackdropClick(pressed: EventTarget | null, clicked: EventTarget | null, dialog: EventTarget): boolean {
  return pressed === dialog && clicked === dialog;
}
