import type { LandingIntent } from "./chatOpener";
import type { ChatLandingTarget, ChatWindowConfig, UnreadRange } from "./types";
import { Option } from "effect";
import {
  findFirstUnreadKey,
  movesUnreadAnchor,
  sameUnreadRange,
  unreadPrecedesRows,
} from "./chatUnread";

type MaybeRange = UnreadRange | null | undefined;

interface ReviseOptions {
  readonly range: MaybeRange;
  readonly permalinked: boolean;
}

interface LocateOptions<TRow> {
  readonly rows: readonly TRow[];
  readonly startProven: boolean;
}

interface ReaderState {
  readonly pending: boolean;
  readonly userScrolled: boolean;
}

interface NextOptions<TCursor> extends ReaderState {
  readonly cursor: () => Option.Option<TCursor>;
}

export type UnreadMove<TCursor> =
  | { readonly kind: "reseed"; readonly cursor: TCursor }
  | { readonly kind: "land"; readonly key: string }
  | { readonly kind: "follow"; readonly key: string };

export class ChatWindowUnread<TRow, TCursor> {
  readonly #config: () => ChatWindowConfig<TRow, TCursor>;
  #range: MaybeRange = undefined;
  #handled = false;
  #placedKey: string | null = null;
  #firstKey: string | null = null;

  constructor(config: () => ChatWindowConfig<TRow, TCursor>) {
    this.#config = config;
  }

  get range() {
    return this.#range;
  }

  get firstKey() {
    return this.#firstKey;
  }

  start(permalinked: boolean) {
    this.#handled = permalinked;
  }

  stop() {
    this.#placedKey = null;
    this.#firstKey = null;
  }

  revise({ range, permalinked }: ReviseOptions) {
    if (range === undefined || sameUnreadRange(range, this.#range)) return false;

    const revised = this.#range !== undefined && movesUnreadAnchor(this.#range, range);
    this.#range = range;
    if (revised) this.#handled = permalinked;

    return true;
  }

  locate({ rows, startProven }: LocateOptions<TRow>) {
    const { unread, keyOf } = this.#config();
    const range = this.#range;
    const precedes =
      unread !== undefined &&
      unreadPrecedesRows({ rows, range, positionOf: unread.positionOf, startProven });
    const key =
      unread === undefined || precedes
        ? null
        : findFirstUnreadKey({ ...unread, rows, range, keyOf });
    const moved = key !== this.#firstKey;
    this.#firstKey = key;

    return moved;
  }

  resolve(intent: LandingIntent): ChatLandingTarget {
    if (intent.kind !== "unread") return intent;
    if (this.#range !== undefined) this.#handled = true;

    const key = this.#firstKey;
    return key === null ? { kind: "end" } : { kind: "key", key, source: "unread" };
  }

  placed(target: ChatLandingTarget) {
    this.#placedKey = target.kind === "key" && target.source === "unread" ? target.key : null;
  }

  next(options: NextOptions<TCursor>) {
    return Option.orElse(this.#late(options), () => this.#follow(options));
  }

  #late({ pending, userScrolled, cursor }: NextOptions<TCursor>) {
    if (this.#handled || this.#range === undefined || pending) {
      return Option.none<UnreadMove<TCursor>>();
    }

    this.#handled = true;
    if (userScrolled) return Option.none<UnreadMove<TCursor>>();

    const anchor = cursor();
    if (Option.isSome(anchor)) {
      return Option.some<UnreadMove<TCursor>>({ kind: "reseed", cursor: anchor.value });
    }

    const key = this.#firstKey;
    return key === null || key === this.#placedKey
      ? Option.none<UnreadMove<TCursor>>()
      : Option.some<UnreadMove<TCursor>>({ kind: "land", key });
  }

  #follow({ pending, userScrolled }: ReaderState) {
    const key = this.#firstKey;
    const placed = this.#placedKey;
    if (pending || userScrolled || placed === null || key === null || key === placed) {
      return Option.none<UnreadMove<TCursor>>();
    }

    return Option.some<UnreadMove<TCursor>>({ kind: "follow", key });
  }
}
