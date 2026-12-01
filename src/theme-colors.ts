/** Colours as Rive takes them: 0xAARRGGBB. */
export interface ThemeColors {
  text: number;
  secondaryText: number;
  track: number;
}

let probe: CanvasRenderingContext2D | null | undefined;

/**
 * Any CSS colour → 0xAARRGGBB, painted over `background` when given (so a
 * translucent colour such as HA's divider comes out opaque, as it looks on
 * the card). Undefined when the browser can't parse `color`.
 */
export function cssColorToArgb(color: string, background?: string): number | undefined {
  if (!color.trim() || !CSS.supports("color", color.trim())) return undefined;
  if (probe === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    probe = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!probe) return undefined;
  probe.clearRect(0, 0, 1, 1);
  for (const layer of [background, color]) {
    if (!layer || !CSS.supports("color", layer.trim())) continue;
    probe.fillStyle = layer.trim();
    probe.fillRect(0, 0, 1, 1);
  }
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
  if (a === 0) return 0;
  // The canvas stores premultiplied colour; getImageData hands it back straight.
  return ((a << 24) | (r << 16) | (g << 8) | b) >>> 0;
}

/** The dashboard theme's colours, read from the card's own CSS variables. */
export function readThemeColors(host: Element, card: Element | null): ThemeColors {
  const style = getComputedStyle(host);
  const variable = (name: string) => style.getPropertyValue(name);
  const background = card ? getComputedStyle(card).backgroundColor : undefined;
  return {
    text: cssColorToArgb(variable("--primary-text-color")) ?? 0xff212121,
    secondaryText: cssColorToArgb(variable("--secondary-text-color")) ?? 0xff727272,
    track: cssColorToArgb(variable("--divider-color"), background) ?? 0xffe0e0e0,
  };
}
