import "./rive-runtime"; // must run before any Rive instance is created
import { Fit, Layout, Rive } from "@rive-app/webgl2";
import { assetUrl } from "./assets";
import type { Brief } from "./brief";
import { BRIEF_HEIGHT } from "./card-layout";

const RIVE_FILE = "nova-poshta-tracker.riv";
const ARTBOARD = "ParcelBrief";
const STATE_MACHINE = "BriefSM";

export interface BriefSceneEvents {
  /** The file is loaded and showing. */
  onReady(): void;
  onError(message: string): void;
}

/**
 * The compact card as drawn by Rive (the ParcelBrief artboard): one parcel in
 * two lines and the number of parcels, on one canvas. The scene only feeds the
 * file's view model; a tap is the owner's to handle.
 *
 * The artboard is laid out in CSS pixels, as wide as the canvas and
 * `BRIEF_HEIGHT` tall; the owner gives the canvas that height.
 */
export class BriefScene {
  private rive?: Rive;
  private ready = false;
  private brief?: Brief;
  private radius = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly events: BriefSceneEvents,
  ) {
    const src = assetUrl(RIVE_FILE);
    const rive = new Rive({
      canvas,
      src,
      artboard: ARTBOARD,
      stateMachine: STATE_MACHINE,
      autoplay: true,
      autoBind: true,
      layout: new Layout({ fit: Fit.Layout, layoutScaleFactor: 1 }),
      onLoad: () => {
        if (this.rive !== rive) return;
        this.ready = true;
        this.resize();
        this.sync();
        this.events.onReady();
      },
      onLoadError: () => {
        if (this.rive === rive) this.events.onError(`Could not load ${src}`);
      },
    });
    this.rive = rive;
  }

  /** Shows `brief`, with the card's corner radius in CSS pixels; safe to call before the file has loaded. */
  update(brief: Brief, radius: number): void {
    this.brief = brief;
    // Never rounder than a pill.
    this.radius = Math.min(Math.max(radius, 0) || 0, BRIEF_HEIGHT / 2);
    this.sync();
  }

  /** Call when the canvas changed size. */
  resize(): void {
    const rive = this.rive;
    if (!this.ready || !rive) return;
    // Twice the screen's density (max 4): the browser scales it down, smoothing edges.
    rive.resizeDrawingSurfaceToCanvas(Math.max(1, Math.min(4, (window.devicePixelRatio || 1) * 2)));
  }

  /** Frees the Rive instance and, with it, the canvas's WebGL2 resources. */
  destroy(): void {
    this.ready = false;
    this.rive?.cleanup();
    this.rive = undefined;
  }

  private sync(): void {
    const vm = this.ready ? this.rive?.viewModelInstance : undefined;
    const brief = this.brief;
    if (!vm || !brief) return;
    setValue(vm.string("title"), brief.title);
    setValue(vm.string("status"), brief.status);
    setValue(vm.string("detail"), brief.detail);
    setValue(vm.string("total"), brief.total);
    setValue(vm.number("stage"), brief.stage);
    setValue(vm.number("progress"), brief.progress);
    setValue(vm.number("cornerRadius"), this.radius);
  }
}

function setValue<T>(property: { value: T } | null, value: T): void {
  if (property && property.value !== value) property.value = value;
}
