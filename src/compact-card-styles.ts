import { css } from "lit";
import { BRIEF_HEIGHT } from "./card-layout";

/** The compact card's styles: the card itself, and the popup that holds the tracker. */
export const compactCardStyles = css`
    :host {
      display: block;
    }
    ha-card {
      overflow: hidden;
    }
    .brief {
      display: block;
      outline: none;
    }
    .brief.opens {
      cursor: pointer;
    }
    .brief.opens:focus-visible {
      /* An outline, drawn over the canvas; an inset shadow would be under it. */
      outline: 2px solid var(--primary-color, #da291c);
      outline-offset: -2px;
    }
    canvas {
      display: block;
      width: 100%;
      height: ${BRIEF_HEIGHT}px;
    }
    .error {
      padding: 8px 16px;
      color: var(--error-color, #db4437);
    }
    .card-title {
      padding: 16px 6% 12px;
      font-size: 16px;
      font-weight: 500;
      color: var(--primary-text-color);
    }
    dialog {
      /* No chrome of its own: the tracker over a dimmed dashboard. */
      width: min(420px, calc(100vw - 32px));
      max-height: calc(100vh - 96px);
      padding: 0;
      border: 0;
      background: none;
      overflow: visible;
    }
    dialog::backdrop {
      background: rgba(0, 0, 0, 0.6);
    }
    .close {
      /* Above the tracker's top right corner, outside it. */
      position: absolute;
      top: -40px;
      right: 0;
      width: 32px;
      height: 32px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.16);
      color: #fff;
      font-size: 22px;
      line-height: 32px;
      cursor: pointer;
    }
    .close:hover,
    .close:focus-visible {
      background: rgba(255, 255, 255, 0.28);
      outline: none;
    }
  `;
