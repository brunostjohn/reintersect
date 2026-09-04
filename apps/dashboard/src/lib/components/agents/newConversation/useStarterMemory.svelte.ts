import type { StarterMemory } from "./engine";
import { Option, Schema } from "effect";
import { PersistedState } from "runed";
import {
  bumpShuffle,
  dismissConversation,
  dismissStarter,
  EMPTY_STARTER_MEMORY,
  pruneExpired,
  recordClick,
  recordDeal,
  recordImpressions,
  rollDay,
  StarterMemorySchema,
} from "./engine";

export const STARTER_MEMORY_STORAGE_PREFIX = "reintersect::preferences::agent-starters";

interface RecordImpressionsInput {
  readonly keys: ReadonlyArray<string>;
  readonly today: string;
  readonly now: number;
}

interface DismissConversationInput {
  readonly conversationId: string;
  readonly lastMessageAt: number;
  readonly now: number;
}

export const starterMemoryStorageKey = (memberId: string) =>
  `${STARTER_MEMORY_STORAGE_PREFIX}::${memberId}`;

const decodeStoredMemory = Schema.decodeUnknownOption(Schema.parseJson(StarterMemorySchema));
const isStarterMemory = Schema.is(StarterMemorySchema);

const starterMemorySerializer = {
  serialize: JSON.stringify,
  deserialize: (raw: string) =>
    Option.getOrElse(decodeStoredMemory(raw), () => EMPTY_STARTER_MEMORY),
};

class StarterMemoryStore {
  readonly #stored: PersistedState<StarterMemory>;

  constructor(memberId: () => string) {
    this.#stored = $derived(
      new PersistedState<StarterMemory>(starterMemoryStorageKey(memberId()), EMPTY_STARTER_MEMORY, {
        serializer: starterMemorySerializer,
      }),
    );
  }

  get current() {
    const stored = this.#stored.current;

    return isStarterMemory(stored) ? stored : EMPTY_STARTER_MEMORY;
  }

  #write(next: StarterMemory) {
    this.#stored.current = next;
  }

  rollDay(today: string) {
    this.#write(rollDay(this.current, today));
  }

  recordDeal(keys: ReadonlyArray<string>, today: string) {
    this.#write(recordDeal({ memory: this.current, keys, today }));
  }

  recordImpressions({ keys, today, now }: RecordImpressionsInput) {
    this.#write(recordImpressions({ memory: this.current, keys, today, now }));
  }

  recordClick(key: string) {
    this.#write(recordClick(this.current, key));
  }

  dismissStarter(key: string, now: number) {
    this.#write(dismissStarter({ memory: this.current, key, now }));
  }

  dismissConversation({ conversationId, lastMessageAt, now }: DismissConversationInput) {
    this.#write(dismissConversation({ memory: this.current, conversationId, lastMessageAt, now }));
  }

  bumpShuffle() {
    this.#write(bumpShuffle(this.current));
  }

  prune(now: number) {
    this.#write(pruneExpired(this.current, now));
  }
}

export const useStarterMemory = (memberId: () => string) => new StarterMemoryStore(memberId);
