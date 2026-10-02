import type { LiveItem } from "$lib/components/agents/live";
import type { ChainPart, IndexedChainPart } from "$lib/components/agents/parts/types";
import { Array, Order } from "effect";
import { untrack } from "svelte";
import { trimToPreviewChanges } from "$lib/components/agents/messages/messageSegments";
import { retainPart } from "$lib/components/agents/parts/itemDetail";

const NO_ITEMS: readonly IndexedChainPart[] = [];

const byPartIndex = Order.mapInput(Order.number, ({ partIndex }: IndexedChainPart) => partIndex);

interface PreviewedItem {
  preview: unknown;
  partIndex: number;
}

const fromPreviews = (items: readonly PreviewedItem[]) =>
  Array.map(items, ({ preview, partIndex }) => ({ part: preview as ChainPart, partIndex }));

interface ChainItemsSources {
  liveItems: () => readonly LiveItem[];
  persisted: () => readonly PreviewedItem[];
  bodyShown: () => boolean;
  bridging: () => boolean;
}

class ChainItems {
  #handedOver = $state.raw(NO_ITEMS);
  #held: readonly LiveItem[];
  readonly #items;
  readonly #fullParts;

  constructor({ liveItems, persisted, bodyShown, bridging }: ChainItemsSources) {
    this.#held = untrack(liveItems);
    this.#items = $derived(
      Array.sort(
        new Map(
          Array.map(
            [
              ...(bridging() ? this.#handedOver : NO_ITEMS),
              ...fromPreviews(persisted()),
              ...fromPreviews(liveItems()),
            ],
            (item) => [item.partIndex, item] as const,
          ),
        ).values(),
        byPartIndex,
      ),
    );
    this.#fullParts = $derived(
      new Map(
        Array.map(
          liveItems(),
          ({ part, preview, partIndex }) =>
            [partIndex, trimToPreviewChanges(part as ChainPart, preview)] as const,
        ),
      ),
    );

    $effect.pre(() => {
      const current = liveItems();

      untrack(() => {
        const previous = this.#held;

        this.#held = current;

        if (previous === current) return;

        const remaining = new Set(Array.map(current, ({ key }) => key));
        const left = Array.filter(previous, ({ key }) => !remaining.has(key));

        if (left.length === 0 || !bodyShown()) return;

        for (const { key, part } of left) retainPart(key, part);
        this.#handedOver = [...(bridging() ? this.#handedOver : NO_ITEMS), ...fromPreviews(left)];
      });
    });
  }

  get items() {
    return this.#items;
  }

  get fullParts() {
    return this.#fullParts;
  }
}

export const useChainItems = (sources: ChainItemsSources) => new ChainItems(sources);
