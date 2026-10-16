import type { ReactiveQuery } from "@reintersect/tiptap-svelte";
import type { IntegrationBlockRow } from "@reintersect/tiptap-svelte/integrationBlocks";
import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";

const PREVIEWS_KEY: unique symbol = Symbol.for("@reintersect/dashboard/integration-block-previews");

export interface IntegrationBlockPreviewInput {
  readonly blockId: string;
  readonly revision: number;
  readonly summary: string;
  readonly tree: unknown;
}

export class IntegrationBlockPreviews {
  readonly #rows = new SvelteMap<string, IntegrationBlockRow>();

  remember = ({ blockId, revision, summary, tree }: IntegrationBlockPreviewInput) => {
    this.#rows.set(blockId, {
      id: blockId,
      revision,
      summary,
      tree,
      final: false,
      reopenable: false,
      canReopen: false,
      audienceSlots: [],
      staleAfter: null,
    });
  };

  settle = (blockId: string) => {
    this.#rows.delete(blockId);
  };

  query = (blockId: () => string): ReactiveQuery<IntegrationBlockRow | null> => {
    const rows = this.#rows;

    return {
      get current() {
        return rows.get(blockId()) ?? null;
      },
      get status() {
        return rows.has(blockId()) ? "complete" : "notFound";
      },
      stale: false,
      error: undefined,
      details: { source: "static" },
    };
  };
}

export const provideIntegrationBlockPreviews = (previews: IntegrationBlockPreviews) =>
  setContext(PREVIEWS_KEY, previews);

export const useIntegrationBlockPreviews = () =>
  getContext<IntegrationBlockPreviews | undefined>(PREVIEWS_KEY);
