import { LitElement, css, html, nothing, type TemplateResult } from "lit";
import { property, query, state } from "lit/decorators.js";
import "./rive-runtime"; // must run before any Rive instance is created
import { Alignment, Fit, Layout, Rive, type ViewModelInstance } from "@rive-app/webgl2";
import { assetUrl } from "./assets";
import { parcelTitle, type Parcel } from "./parcels";
import { readThemeColors } from "./theme-colors";
import { trackerState } from "./tracker-state";

export const TRACKER_ROW_TAG = "nova-poshta-tracker-row";

const RIVE_FILE = "nova-poshta-tracker.riv";
const ARTBOARD = "ParcelTracker";
const STATE_MACHINE = "TrackerSM";

/**
 * One parcel's journey, drawn by Rive: a small header (who it is from, its
 * number) and the animated tracker. The row only feeds the file's view model
 * (ParcelTrackerVM): stage, progress, the two text lines, the arrival pulse
 * and the theme's colours. See src/tracker-state.ts for the mapping.
 *
 * Each row owns one canvas and one Rive instance, so the card limits how many
 * rows it creates (see maxParcels in src/parcels.ts).
 */
export class TrackerRow extends LitElement {
  /** The parcel to show; without one the row plays the preview pose. */
  @property({ attribute: false }) parcel?: Parcel;

  /** Changes when the dashboard theme does, so the colours are read again. */
  @property({ attribute: false }) themeKey?: unknown;

  @state() private loadError?: string;

  @query("canvas") private canvas?: HTMLCanvasElement;

  private rive?: Rive;
  private riveReady = false;
  private resizeObserver?: ResizeObserver;

  override connectedCallback(): void {
    super.connectedCallback();
    // HA detaches and reattaches cards when switching views; rebuild if needed.
    if (this.hasUpdated && !this.rive) this.createRive();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.destroyRive();
  }

  protected override firstUpdated(): void {
    this.createRive();
  }

  protected override updated(): void {
    this.syncToRive();
  }

  protected override render(): TemplateResult {
    const parcel = this.parcel;
    return html`
      ${parcel
        ? html`<div class="header">
            <span class="title">${parcelTitle(parcel)}</span>
            <span class="number">${parcel.Number}</span>
          </div>`
        : nothing}
      <canvas></canvas>
      ${this.loadError ? html`<div class="error">${this.loadError}</div>` : nothing}
    `;
  }

  // ---- Parcel → Rive --------------------------------------------------------

  /** The view model instance bound to the artboard (`autoBind`), once loaded. */
  private get viewModel(): ViewModelInstance | undefined {
    return (this.riveReady && this.rive?.viewModelInstance) || undefined;
  }

  private syncToRive(): void {
    const vm = this.viewModel;
    if (!vm) return;
    const tracker = trackerState(this.parcel);
    // The row sits in the card's shadow root, next to (inside) its ha-card.
    const root = this.getRootNode();
    const card = root instanceof ShadowRoot ? root.querySelector("ha-card") : null;
    const colors = readThemeColors(this, card);

    const numbers = { stage: tracker.stage, progress: tracker.progress };
    for (const [name, value] of Object.entries(numbers)) {
      const prop = vm.number(name);
      if (prop && prop.value !== value) prop.value = value;
    }
    const strings = { statusLabel: tracker.statusLabel, etaLabel: tracker.etaLabel };
    for (const [name, value] of Object.entries(strings)) {
      const prop = vm.string(name);
      if (prop && prop.value !== value) prop.value = value;
    }
    const arrived = vm.boolean("isArrived");
    if (arrived && arrived.value !== tracker.isArrived) arrived.value = tracker.isArrived;
    const themed = { textColor: colors.text, secondaryTextColor: colors.secondaryText, trackColor: colors.track };
    for (const [name, value] of Object.entries(themed)) {
      const prop = vm.color(name);
      if (prop && prop.value !== value) prop.value = value;
    }
  }

  // ---- Rive management ------------------------------------------------------

  /** Twice the screen's density (max 4): the browser scales it down, smoothing edges. */
  private pixelRatio(): number {
    return Math.min(4, (window.devicePixelRatio || 1) * 2);
  }

  private createRive(): void {
    this.destroyRive();
    const canvas = this.canvas;
    if (!canvas || !this.isConnected) return;

    this.loadError = undefined;
    const src = assetUrl(RIVE_FILE);
    const rive = new Rive({
      canvas,
      src,
      artboard: ARTBOARD,
      stateMachine: STATE_MACHINE,
      autoplay: true,
      autoBind: true,
      layout: new Layout({ fit: Fit.Contain, alignment: Alignment.Center }),
      onLoad: () => {
        if (this.rive !== rive) return;
        this.riveReady = true;
        rive.resizeDrawingSurfaceToCanvas(this.pixelRatio());
        this.syncToRive();
      },
      onLoadError: () => {
        if (this.rive !== rive) return;
        this.loadError = `Could not load ${src}`;
      },
    });
    this.rive = rive;

    this.resizeObserver = new ResizeObserver(() => {
      if (this.riveReady) this.rive?.resizeDrawingSurfaceToCanvas(this.pixelRatio());
    });
    this.resizeObserver.observe(canvas);
  }

  /** Frees the Rive instance and, with it, the canvas's WebGL2 resources. */
  private destroyRive(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.riveReady = false;
    if (this.rive) {
      this.rive.cleanup();
      this.rive = undefined;
    }
  }

  static override styles = css`
    :host {
      display: block;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      padding: 12px 6% 0;
      font-size: 12px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--secondary-text-color);
    }
    .title,
    .number {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .number {
      flex: none;
      font-variant-numeric: tabular-nums;
    }
    canvas {
      display: block;
      width: 100%;
      /* The artboard is 400 × 160. */
      aspect-ratio: 5 / 2;
    }
    .error {
      padding: 8px 16px;
      color: var(--error-color, #db4437);
    }
  `;
}

if (!customElements.get(TRACKER_ROW_TAG)) customElements.define(TRACKER_ROW_TAG, TrackerRow);
