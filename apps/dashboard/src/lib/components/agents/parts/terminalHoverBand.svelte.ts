import type { TerminalHoverBuffer } from "./terminalHoverLine";
import { hoverBandGeometry, resolveLogicalLineSpan, visualRowAt } from "./terminalHoverLine";

export interface TerminalHoverFrame {
  readonly rowsElement: Element;
  readonly wrapper: HTMLElement;
  readonly rows: number;
  readonly viewportY: number;
  readonly buffer: TerminalHoverBuffer;
}

export interface TerminalHoverBandOptions {
  readonly rowHeight: () => number;
  readonly frame: () => TerminalHoverFrame | undefined;
}

interface HoverBandOrigins {
  readonly rowsTop: number;
  readonly wrapperTop: number;
}

interface HoverBandRect {
  readonly top: number;
  readonly height: number;
}

export class TerminalHoverBand {
  #options: TerminalHoverBandOptions;
  #origins: HoverBandOrigins | undefined;
  #pointerY: number | undefined;
  #frameId: number | undefined;
  #rect = $state.raw<HoverBandRect | undefined>(undefined);

  constructor(options: TerminalHoverBandOptions) {
    this.#options = options;
  }

  get rect() {
    return this.#rect;
  }

  pointerMoved(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;

    this.#pointerY = event.clientY;
    this.refresh();
  }

  refresh() {
    if (this.#pointerY === undefined || this.#frameId !== undefined) return;

    this.#frameId = requestAnimationFrame(() => {
      this.#frameId = undefined;
      this.#rect = this.#resolve();
    });
  }

  invalidate() {
    this.#origins = undefined;
  }

  clear() {
    if (this.#frameId !== undefined) cancelAnimationFrame(this.#frameId);

    this.#frameId = undefined;
    this.#pointerY = undefined;
    this.#origins = undefined;
    this.#rect = undefined;
  }

  #resolve() {
    const pointerY = this.#pointerY;
    const frame = this.#options.frame();
    if (pointerY === undefined || !frame) return undefined;

    const origins = this.#resolveOrigins(frame);
    const rowHeight = this.#options.rowHeight();
    const { rows, buffer, viewportY } = frame;
    const visualRow = visualRowAt({ pointerY, rowsTop: origins.rowsTop, rowHeight, rows });
    if (visualRow === undefined) return undefined;

    const span = resolveLogicalLineSpan({ buffer, viewportY, rows, visualRow });
    if (!span) return undefined;

    return hoverBandGeometry({ ...origins, rowHeight, span });
  }

  #resolveOrigins(frame: TerminalHoverFrame) {
    if (this.#origins) return this.#origins;

    this.#origins = {
      rowsTop: frame.rowsElement.getBoundingClientRect().top,
      wrapperTop: frame.wrapper.getBoundingClientRect().top,
    };

    return this.#origins;
  }
}
