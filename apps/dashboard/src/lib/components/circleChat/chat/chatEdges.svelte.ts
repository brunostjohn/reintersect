import { watch } from "runed";

const LATEST_EDGE_PX = 4;
const AWAY_MIN_PX = 50;

interface ChatEdgesOptions {
  readonly scrollElement: () => HTMLElement | null;
  readonly fadeBand: () => number;
  readonly markLatestRead: () => void;
  readonly repaints: ReadonlyArray<() => unknown>;
}

const distanceFromBottom = (element: HTMLElement) =>
  element.scrollHeight - element.scrollTop - element.clientHeight;

export class ChatEdges {
  readonly #options: ChatEdgesOptions;
  readonly #frame = { id: 0 };
  #awayFromBottom = $state(false);
  #fadeReach = $state(0);

  constructor(options: ChatEdgesOptions) {
    this.#options = options;

    watch([...options.repaints], () => this.#syncAfterPaint());
    $effect(() => () => cancelAnimationFrame(this.#frame.id));
  }

  get awayFromBottom() {
    return this.#awayFromBottom;
  }

  get fadeReach() {
    return this.#fadeReach;
  }

  handleScroll = () => {
    const element = this.#options.scrollElement();
    if (element === null) return;
    if (this.#sync(element) <= LATEST_EDGE_PX) this.#options.markLatestRead();
  };

  #sync(element: HTMLElement) {
    const distance = distanceFromBottom(element);
    this.#awayFromBottom = distance > Math.max(AWAY_MIN_PX, element.clientHeight / 2);
    this.#fadeReach = Math.min(this.#options.fadeBand(), Math.max(0, Math.round(distance)));

    return distance;
  }

  #syncAfterPaint() {
    cancelAnimationFrame(this.#frame.id);
    this.#frame.id = requestAnimationFrame(() => {
      this.#frame.id = requestAnimationFrame(() => {
        const element = this.#options.scrollElement();
        if (element === null) return;

        const distance = this.#sync(element);
        if (distance <= LATEST_EDGE_PX && document.hasFocus()) this.#options.markLatestRead();
      });
    });
  }
}
