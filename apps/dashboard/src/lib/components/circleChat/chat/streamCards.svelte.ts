import type {
  MessageSource,
  ProactiveRelatedSource,
  StreamCardSource,
  StreamSource,
} from "$lib/components/circleChat/rowSources";
import type {
  ChatRow,
  ConversationLabel,
  RelatedConversation,
} from "$lib/components/circleChat/types";
import { Array, Option, pipe } from "effect";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { withMessageCards } from "$lib/components/circleChat/rows";
import { memoTopicPostIds } from "$lib/components/circleChat/tray/voiceMemoView";

export const STREAM_CARD_TTL = "1m";

export const STREAM_CARD_WAIT_MS = 2000;

export interface CardRead<TCard, TLabel> {
  readonly card: TCard | undefined;
  readonly label: TLabel | null;
  readonly settled: boolean;
}

export type StreamCardRead = CardRead<StreamCardSource, ConversationLabel>;

export type RelatedCardRead = CardRead<ProactiveRelatedSource, RelatedConversation>;

interface CardQuery<TCard> {
  readonly current: TCard | undefined;
  readonly complete: boolean;
  readonly error: unknown;
}

interface CardReadOptions<TCard, TLabel> {
  readonly query: CardQuery<TCard>;
  readonly label: (card: TCard) => TLabel;
}

export const useCardRead = <TCard, TLabel>({ query, label }: CardReadOptions<TCard, TLabel>) => {
  let waited = $state(false);
  const labelled = $derived(query.current === undefined ? null : label(query.current));

  $effect(() => {
    const timer = setTimeout(() => {
      waited = true;
    }, STREAM_CARD_WAIT_MS);

    return () => clearTimeout(timer);
  });

  return {
    get card() {
      return query.current;
    },
    get label() {
      return labelled;
    },
    get settled() {
      return query.current !== undefined || query.complete || query.error !== undefined || waited;
    },
  };
};

export class CardReads<TRead> {
  readonly #reads = new SvelteMap<string, TRead>();

  get = (postId: string) => this.#reads.get(postId);

  register = (postId: string, read: TRead) => {
    untrack(() => this.#reads.set(postId, read));

    return () =>
      untrack(() => {
        if (this.#reads.get(postId) === read) this.#reads.delete(postId);
      });
  };
}

const distinctIds = (
  entries: ReadonlyArray<StreamSource>,
  idOf: (message: MessageSource) => string | null | undefined,
) =>
  Array.dedupe(
    Array.filterMap(entries, ({ message }) =>
      pipe(Option.fromNullable(message), Option.flatMapNullable(idOf)),
    ),
  );

const streamConversationIds = (entries: ReadonlyArray<StreamSource>) =>
  distinctIds(entries, ({ postId }) => postId);

const messageTopicIds = ({ postId, voiceMemos }: MessageSource) =>
  Array.filter(memoTopicPostIds(voiceMemos ?? []), (id) => id !== postId);

const streamRelatedIds = (entries: ReadonlyArray<StreamSource>) =>
  Array.dedupe([
    ...distinctIds(entries, ({ proactive }) => proactive?.relatedPostId),
    ...Array.flatMap(entries, ({ message }) =>
      message === undefined ? [] : messageTopicIds(message),
    ),
  ]);

const settledLabel = <TLabel>(
  postId: string | null | undefined,
  readOf: (postId: string) => CardRead<unknown, TLabel> | undefined,
) =>
  Option.match(Option.fromNullable(postId), {
    onNone: (): Option.Option<TLabel | null> => Option.some(null),
    onSome: (id) =>
      pipe(
        Option.fromNullable(readOf(id)),
        Option.filter(({ settled }) => settled),
        Option.map(({ label }) => label),
      ),
  });

interface StreamCardsOptions<TEntry extends StreamSource> {
  readonly entries: () => ReadonlyArray<TEntry>;
  readonly keyOf: (entry: TEntry) => string;
  readonly landing: () => boolean;
  readonly target: () => string | null;
}

export class StreamCards<TEntry extends StreamSource = StreamSource> {
  readonly #conversations = new CardReads<StreamCardRead>();
  readonly #related = new CardReads<RelatedCardRead>();
  readonly #presented = new Map<string, ChatRow>();
  readonly #conversationIds: ReadonlyArray<string>;
  readonly #relatedIds: ReadonlyArray<string>;
  readonly #settled: boolean;
  readonly #heldKeys: ReadonlySet<string>;
  readonly #landing: () => boolean;
  readonly #loaded: boolean;
  #cold = $state(false);
  #opened = $state(false);

  constructor({ entries, keyOf, landing, target }: StreamCardsOptions<TEntry>) {
    this.#landing = landing;
    this.#loaded = $derived(entries().length > 0);
    this.#conversationIds = $derived(streamConversationIds(entries()));
    this.#relatedIds = $derived(streamRelatedIds(entries()));
    this.#settled = $derived(
      Array.every(this.#conversationIds, (id) => this.#conversations.get(id)?.settled === true) &&
        Array.every(this.#relatedIds, (id) => this.#related.get(id)?.settled === true),
    );
    this.#heldKeys = $derived(
      new Set(
        Array.filterMap(entries(), (entry) =>
          entry.message === undefined ||
          keyOf(entry) === target() ||
          this.#presented.has(entry.message.id) ||
          this.#messageSettled(entry.message)
            ? Option.none()
            : Option.some(keyOf(entry)),
        ),
      ),
    );

    $effect(() => {
      const present = new Set(Array.map(entries(), keyOf));

      untrack(() => {
        for (const key of this.#presented.keys()) {
          if (!present.has(key)) this.#presented.delete(key);
        }
      });
    });

    $effect(() => {
      if (landing()) {
        this.#cold = false;
        this.#opened = false;
        return;
      }
      if (this.#opened || entries().length === 0) return;
      if (!this.#settled) {
        this.#cold = true;
        return;
      }
      if (!this.#cold) {
        this.#opened = true;
        return;
      }

      const frame = {
        id: requestAnimationFrame(() => {
          frame.id = requestAnimationFrame(() => {
            this.#opened = true;
          });
        }),
      };

      return () => cancelAnimationFrame(frame.id);
    });
  }

  get conversations() {
    return this.#conversations;
  }

  get related() {
    return this.#related;
  }

  get conversationIds() {
    return this.#conversationIds;
  }

  get relatedIds() {
    return this.#relatedIds;
  }

  get heldKeys() {
    return this.#heldKeys;
  }

  get veiled() {
    if (!this.#loaded) return false;

    return this.#landing() || (!this.#opened && (!this.#settled || this.#cold));
  }

  #topicLabels(message: MessageSource | undefined) {
    const ids = message === undefined ? [] : messageTopicIds(message);

    return Option.map(
      Option.all(Array.map(ids, (id) => settledLabel(id, this.#related.get))),
      Array.filterMap((label) =>
        Option.map(Option.fromNullable(label), ({ postId, title }) => ({ postId, title })),
      ),
    );
  }

  #messageSettled(message: MessageSource) {
    return (
      Option.isSome(settledLabel(message.postId, this.#conversations.get)) &&
      Option.isSome(settledLabel(message.proactive?.relatedPostId, this.#related.get)) &&
      Option.isSome(this.#topicLabels(message))
    );
  }

  startsConversation = ({ message }: TEntry) => {
    const card =
      message?.postId == null ? undefined : this.#conversations.get(message.postId)?.card;

    return message !== undefined && card !== undefined && message.createdAt <= card.createdAt;
  };

  decorate = (row: ChatRow | null, { message }: TEntry) => {
    if (row?.kind !== "message") return row;

    const conversation = settledLabel(message?.postId, this.#conversations.get);
    const related = settledLabel(message?.proactive?.relatedPostId, this.#related.get);
    const topics = this.#topicLabels(message);

    if (Option.isNone(conversation) || Option.isNone(related) || Option.isNone(topics)) {
      return this.#presented.get(row.messageId) ?? null;
    }

    const decorated = withMessageCards(row, {
      conversation: Option.getOrNull(conversation),
      related: Option.getOrNull(related),
      topics: topics.value,
    });
    this.#presented.set(row.messageId, decorated);

    return decorated;
  };
}
