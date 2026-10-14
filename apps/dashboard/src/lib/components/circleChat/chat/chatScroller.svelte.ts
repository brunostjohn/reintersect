const RESTING_RUNWAY_PX = 800;
const MOUNT_OVERSCAN = 1;
const SETTLED_OVERSCAN_DELAY_MS = 250;
const SCROLLBAR_LANE_PX = 16;

export const CHAT_LOOKAHEAD_VIEWPORTS = 4;

export const CHAT_SCROLLER_CLASS =
  "absolute inset-x-0 top-0 flex flex-col overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-gutter:stable]";

export const chatFadeMaskStyle = (reach: number) => ({
  image: `linear-gradient(to bottom, black calc(100% - ${reach}px), ${reach > 0 ? "rgb(0 0 0 / 0.25)" : "black"}), linear-gradient(black, black)`,
  size: `100% 100%, ${SCROLLBAR_LANE_PX}px 100%`, // i18n-ignore: CSS declaration
  position: "0 0, 100% 0",
  repeat: "no-repeat",
});

interface ChatListInsetOptions {
  readonly endInset: number;
  readonly fadeInset: number | null;
  readonly typingSlot: number;
}

export const chatListEndInset = ({ endInset, fadeInset, typingSlot }: ChatListInsetOptions) =>
  Math.max(endInset, (fadeInset ?? endInset) + typingSlot) - (fadeInset ?? 0);

interface ChatAwayOptions {
  readonly awayFromBottom: boolean;
  readonly controller:
    | {
        readonly total: number;
        readonly openingPending: boolean;
        readonly provenEnd: boolean;
      }
    | undefined;
}

export const isChatAwayFromLatest = ({ awayFromBottom, controller }: ChatAwayOptions) =>
  controller !== undefined &&
  controller.total > 0 &&
  !controller.openingPending &&
  (awayFromBottom || !controller.provenEnd);

class SettledOverscan {
  #current = $state(MOUNT_OVERSCAN);

  constructor(itemSize: number) {
    $effect(() => {
      const timer = setTimeout(
        () => (this.#current = Math.ceil(RESTING_RUNWAY_PX / itemSize)),
        SETTLED_OVERSCAN_DELAY_MS,
      );

      return () => clearTimeout(timer);
    });
  }

  get current() {
    return this.#current;
  }
}

export const useSettledOverscan = (itemSize: number) => new SettledOverscan(itemSize);
