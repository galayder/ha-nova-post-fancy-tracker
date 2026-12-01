import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { property, query, state } from "lit/decorators.js";
import "./rive-runtime"; // must run before any Rive instance is created
import { Alignment, Fit, Layout, Rive, type ViewModelInstance } from "@rive-app/webgl2";
import { assetUrl } from "./assets";
import { readThemeColors } from "./theme-colors";
import { isUnavailable, trackerState } from "./tracker-state";
import type { HassEntity, HomeAssistant, NovaPoshtaCardConfig } from "./types";

export const NOVA_POSHTA_CARD_TAG = "nova-poshta-card";
export const NOVA_POSHTA_CARD_EDITOR_TAG = "nova-poshta-card-editor";

const RIVE_FILE = "nova-poshta-tracker.riv";
const ARTBOARD = "ParcelTracker";
const STATE_MACHINE = "TrackerSM";

/**
 * A parcel's journey, drawn by Rive. The card only feeds the file's view
 * model (ParcelTrackerVM): stage, progress, the two text lines, the arrival
 * pulse and the theme's colours. See src/tracker-state.ts for the mapping.
 */
export class NovaPoshtaCard extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;

  @state() private config?: NovaPoshtaCardConfig;
  @state() private loadError?: string;

  @query("canvas") private canvas?: HTMLCanvasElement;

  private rive?: Rive;
  private riveReady = false;
  private resizeObserver?: ResizeObserver;

  // ---- Home Assistant card API ---------------------------------------------

  static async getConfigElement(): Promise<HTMLElement> {
    await import("./nova-poshta-card-editor");
    return document.createElement(NOVA_POSHTA_CARD_EDITOR_TAG);
  }

  static getStubConfig(hass?: HomeAssistant): Omit<NovaPoshtaCardConfig, "type"> {
    // A sensor made from the README's REST snippet carries these attributes.
    const parcel = Object.values(hass?.states ?? {}).find(
      (entity) => entity.entity_id.startsWith("sensor.") && "WarehouseRecipient" in entity.attributes,
    );
    return parcel ? { entity: parcel.entity_id } : {};
  }

  setConfig(config: NovaPoshtaCardConfig): void {
    if (!config || typeof config !== "object") throw new Error("Invalid configuration");
    if (config.entity !== undefined && typeof config.entity !== "string") {
      throw new Error("'entity' must be an entity id, e.g. sensor.nova_poshta_parcel");
    }
    if (config.name !== undefined && typeof config.name !== "string") {
      throw new Error("'name' must be text");
    }
    this.config = { ...config };
  }

  getCardSize(): number {
    return 3;
  }

  getGridOptions(): Record<string, number> {
    return { columns: 12, rows: 3, min_columns: 6, min_rows: 3 };
  }

  // ---- Lifecycle -----------------------------------------------------------

  override connectedCallback(): void {
    super.connectedCallback();
    // HA detaches and reattaches cards when switching views; rebuild if needed.
    if (this.hasUpdated && !this.rive) this.createRive();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.destroyRive();
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (changed.size === 1 && changed.has("hass")) {
      // hass changes on every state change in the house: only ours matter.
      const prev = changed.get("hass") as HomeAssistant | undefined;
      return !prev || prev.themes !== this.hass?.themes || this.entityOf(prev) !== this.entity;
    }
    return true;
  }

  protected override firstUpdated(): void {
    this.createRive();
  }

  protected override updated(): void {
    this.syncToRive();
  }

  protected override render(): TemplateResult {
    if (!this.config) return html``;
    const entity = this.entity;
    const title = this.config.name ?? (entity?.attributes.friendly_name as string | undefined) ?? "Nova Poshta";
    const number = isUnavailable(entity) ? undefined : entity?.attributes.Number;
    return html`
      <ha-card>
        <div class="header">
          <span class="title">${title}</span>
          ${number ? html`<span class="number">${number}</span>` : nothing}
        </div>
        <canvas></canvas>
        ${this.loadError ? html`<div class="error">${this.loadError}</div>` : nothing}
      </ha-card>
    `;
  }

  // ---- Home Assistant → Rive -----------------------------------------------

  private entityOf(hass: HomeAssistant | undefined): HassEntity | undefined {
    const id = this.config?.entity;
    return id ? hass?.states[id] : undefined;
  }

  private get entity(): HassEntity | undefined {
    return this.entityOf(this.hass);
  }

  /** The view model instance bound to the artboard (`autoBind`), once loaded. */
  private get viewModel(): ViewModelInstance | undefined {
    return (this.riveReady && this.rive?.viewModelInstance) || undefined;
  }

  private syncToRive(): void {
    const vm = this.viewModel;
    if (!vm) return;
    // A missing or unavailable entity shows the preview pose (the card picker).
    const tracker = trackerState(this.entity);
    const colors = readThemeColors(this, this.renderRoot.querySelector("ha-card"));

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

  // ---- Rive management -----------------------------------------------------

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
    ha-card {
      overflow: hidden;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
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
