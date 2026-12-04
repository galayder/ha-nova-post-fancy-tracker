import "./rive-runtime"; // must run before any Rive instance is created
import { Fit, Layout, Rive, type ViewModelInstance, type ViewModelInstanceList } from "@rive-app/webgl2";
import { assetUrl } from "./assets";
import { doorRadius } from "./card-layout";
import type { Door } from "./doors";
import type { Direction } from "./parcels";

const RIVE_FILE = "nova-poshta-tracker.riv";
const ARTBOARD = "ParcelCard";
const STATE_MACHINE = "CardSM";
/** The view model of one door; the card's lists hold instances of it. */
const DOOR_VIEW_MODEL = "ParcelTrackerVM";
/** The largest drawing surface, in pixels: a tall card on a dense screen stays affordable. */
const MAX_SURFACE = 8_000_000;

const TABS: Direction[] = ["incoming", "outgoing"];

/** What the scene is told to show. */
export interface CardContent {
  incoming: Door[];
  outgoing: Door[];
  incomingLabel: string;
  outgoingLabel: string;
  /** The corner radius of the card's inside, in CSS pixels. */
  radius: number;
}

export interface CardSceneEvents {
  /** The file is loaded and showing. */
  onReady(): void;
  /** A tab was clicked. */
  onTab(tab: Direction): void;
  onError(message: string): void;
}

/**
 * The card as drawn by Rive (the ParcelCard artboard): a tab bar and the
 * doors of the selected tab, on one canvas. The scene only feeds the file's
 * view model; which tab is selected lives in the file and is reported back.
 *
 * The artboard is laid out in CSS pixels, as wide as the canvas: its doors
 * reflow to that width. It is as tall as the canvas too: the owner makes the
 * canvas tall enough for the first door and a fifth of the second
 * (src/card-layout.ts), and the scene scrolls to the rest by drag or wheel.
 */
export class CardScene {
  private rive?: Rive;
  private ready = false;
  private content?: CardContent;
  /** The door instances in each list, in order, by key. */
  private doors: Record<Direction, Map<string, ViewModelInstance>> = { incoming: new Map(), outgoing: new Map() };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: CardSceneEvents,
    /** The tab to open on. The scene starts on Incoming and slides to Outgoing when told to. */
    startTab: Direction = "incoming",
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
        // The file's default instance lists sample parcels, for the previewer.
        for (const tab of TABS) this.clear(this.list(tab));
        rive.viewModelInstance?.number("tab")?.on(() => this.events.onTab(this.tab));
        if (startTab === "outgoing") setValue(rive.viewModelInstance?.number("tab") ?? null, 1);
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

  /** The selected tab. */
  get tab(): Direction {
    return this.rive?.viewModelInstance?.number("tab")?.value === 1 ? "outgoing" : "incoming";
  }

  /** Shows `content`; safe to call before the file has loaded. */
  update(content: CardContent): void {
    this.content = content;
    this.sync();
  }

  /** Call when the canvas changed size. */
  resize(): void {
    const rive = this.rive;
    if (!this.ready || !rive) return;
    rive.resizeDrawingSurfaceToCanvas(this.pixelRatio());
  }

  /** Frees the Rive instance and, with it, the canvas's WebGL2 resources. */
  destroy(): void {
    this.ready = false;
    this.doors = { incoming: new Map(), outgoing: new Map() };
    this.rive?.cleanup();
    this.rive = undefined;
  }

  // ---- Content → Rive -------------------------------------------------------

  private sync(): void {
    const vm = this.ready ? this.rive?.viewModelInstance : undefined;
    const content = this.content;
    if (!vm || !content) return;
    const radius = doorRadius(content.radius);
    setValue(vm.string("incomingLabel"), content.incomingLabel);
    setValue(vm.string("outgoingLabel"), content.outgoingLabel);
    setValue(vm.number("cornerRadius"), radius);
    for (const tab of TABS) this.syncDoors(tab, content[tab], radius);
  }

  private syncDoors(tab: Direction, doors: Door[], radius: number): void {
    const list = this.list(tab);
    const model = this.rive?.viewModelByName(DOOR_VIEW_MODEL);
    if (!list || !model) return;

    const current = this.doors[tab];
    const keys = doors.map((door) => door.key);
    if (keys.length !== current.size || [...current.keys()].some((key, index) => key !== keys[index])) {
      // The list changed shape: rebuild it, keeping the instances of doors that stay.
      this.clear(list);
      const next = new Map<string, ViewModelInstance>();
      for (const key of keys) {
        const instance = current.get(key) ?? model.instance();
        next.set(key, instance);
        list.addInstance(instance);
      }
      this.doors[tab] = next;
    }
    for (const door of doors) {
      const instance = this.doors[tab].get(door.key);
      if (!instance) continue;
      const { state } = door;
      setValue(instance.number("stage"), state.stage);
      setValue(instance.number("progress"), state.progress);
      setValue(instance.boolean("isArrived"), state.isArrived);
      setValue(instance.number("place"), state.place);
      setValue(instance.string("hint"), state.hint);
      setValue(instance.string("title"), state.title);
      setValue(instance.string("number"), state.number);
      setValue(instance.string("statusLabel"), state.statusLabel);
      setValue(instance.string("etaLabel"), state.etaLabel);
      setValue(instance.number("cornerRadius"), radius);
    }
  }

  private list(tab: Direction): ViewModelInstanceList | undefined {
    return this.rive?.viewModelInstance?.list(tab) ?? undefined;
  }

  private clear(list: ViewModelInstanceList | undefined): void {
    while (list && list.length > 0) list.removeInstanceAt(list.length - 1);
  }

  // ---- Sizing ---------------------------------------------------------------

  /**
   * Twice the screen's density (max 4): the browser scales it down, smoothing
   * edges. Less for a canvas so large that this would cost too much memory.
   */
  private pixelRatio(): number {
    const density = window.devicePixelRatio || 1;
    const area = this.canvas.clientWidth * this.canvas.clientHeight;
    const affordable = area ? Math.sqrt(MAX_SURFACE / area) : 4;
    return Math.max(1, Math.min(4, density * 2, affordable));
  }
}

function setValue<T>(property: { value: T } | null, value: T): void {
  if (property && property.value !== value) property.value = value;
}
