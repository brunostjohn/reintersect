import type { RelatedCardRead } from "$lib/components/circleChat/chat/streamCards.svelte";
import type { PaneEventSource } from "$lib/components/circleChat/rowSources";
import type { VoiceTopicLinkView } from "$lib/components/circleChat/tray/types";
import type { ChatMessageRow } from "$lib/components/circleChat/types";
import type { RowKey } from "$lib/components/zero";
import { Array, Option, pipe } from "effect";
import { untrack } from "svelte";
import { CardReads } from "$lib/components/circleChat/chat/streamCards.svelte";
import { memoTopicPostIds } from "$lib/components/circleChat/tray/voiceMemoView";
import { paneRowKey } from "./paneTimeline";

export interface PaneTopicEvent extends PaneEventSource {
  readonly replyId: string | null;
}

interface PaneTopicList {
  readonly loadedRows: ReadonlyArray<PaneTopicEvent>;
  readonly navigationKey: RowKey | null;
}

interface PaneTopicLink {
  readonly controller: () => PaneTopicList | undefined;
  readonly permalink: () => string | null;
}

interface PaneMemoTopicsOptions {
  readonly firstEvents: () => ReadonlyArray<PaneTopicEvent>;
  readonly landed: () => boolean;
}

const NO_LINK: PaneTopicLink = { controller: () => undefined, permalink: () => null };

const topicIdsOf = ({ reply }: PaneTopicEvent) =>
  reply === undefined
    ? []
    : Array.filter(memoTopicPostIds(reply.voiceMemos ?? []), (id) => id !== reply.postId);

export class PaneMemoTopics {
  readonly #reads = new CardReads<RelatedCardRead>();
  readonly #presented = new Map<string, ChatMessageRow>();
  readonly #relatedIds: ReadonlyArray<string>;
  readonly #settled: boolean;
  readonly #holding: boolean;
  readonly #heldKeys: ReadonlySet<string>;
  #link = $state.raw<PaneTopicLink>(NO_LINK);
  #opened = $state(false);

  constructor({ firstEvents, landed }: PaneMemoTopicsOptions) {
    const listed = $derived.by(() => this.#link.controller()?.loadedRows ?? []);
    const target = $derived.by(
      () => this.#link.permalink() ?? this.#link.controller()?.navigationKey?.toString() ?? null,
    );

    this.#relatedIds = $derived(
      Array.dedupe(Array.flatMap([...firstEvents(), ...listed], topicIdsOf)),
    );
    this.#settled = $derived(
      Array.every(this.#relatedIds, (id) => this.#reads.get(id)?.settled === true),
    );
    this.#holding = $derived(!(this.#opened || (landed() && this.#settled)));
    this.#heldKeys = $derived(
      new Set(
        Array.filterMap(listed, (event) => {
          const key = paneRowKey(event);

          return event.reply === undefined ||
            key === target ||
            this.#presented.has(key) ||
            Option.isSome(this.#topicsOf(event))
            ? Option.none()
            : Option.some(key);
        }),
      ),
    );

    $effect(() => {
      if (this.#opened || !landed() || !this.#settled) return;

      this.#opened = true;
    });

    $effect(() => {
      const present = new Set(Array.map(listed, paneRowKey));

      untrack(() => {
        for (const key of this.#presented.keys()) {
          if (!present.has(key)) this.#presented.delete(key);
        }
      });
    });
  }

  get reads() {
    return this.#reads;
  }

  get relatedIds() {
    return this.#relatedIds;
  }

  get holding() {
    return this.#holding;
  }

  get heldKeys() {
    return this.#heldKeys;
  }

  connect = (link: PaneTopicLink) => {
    this.#link = link;

    return () => {
      if (this.#link === link) this.#link = NO_LINK;
    };
  };

  decorate = (row: ChatMessageRow | null, event: PaneTopicEvent) => {
    if (row === null) return row;

    const key = paneRowKey(event);
    const topics = this.#topicsOf(event);

    if (Option.isNone(topics)) return this.#presented.get(key) ?? null;

    const decorated = { ...row, memoTopics: topics.value };
    this.#presented.set(key, decorated);

    return decorated;
  };

  #labelOf(postId: string) {
    return pipe(
      Option.fromNullable(this.#reads.get(postId)),
      Option.filter(({ settled }) => settled),
      Option.map(({ label }) => label),
    );
  }

  #topicsOf(event: PaneTopicEvent) {
    return Option.map(
      Option.all(Array.map(topicIdsOf(event), (id) => this.#labelOf(id))),
      Array.filterMap((label) =>
        Option.map(
          Option.fromNullable(label),
          ({ postId, title }): VoiceTopicLinkView => ({ postId, title }),
        ),
      ),
    );
  }
}
