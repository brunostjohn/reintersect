<script module lang="ts">
  export interface StreamCardFixtureSource {
    readonly card: StreamCardSource | undefined;
    readonly settled: boolean;
  }
</script>

<script lang="ts">
  import type { RowContext, StreamCardSource } from "$lib/components/circleChat/rowSources";
  import type { CardReads, StreamCardRead } from "./streamCards.svelte";
  import { onDestroy, untrack } from "svelte";
  import { streamLabel } from "$lib/components/circleChat/rows";

  interface Props {
    reads: CardReads<StreamCardRead>;
    postId: string;
    context: RowContext;
    source: (postId: string) => StreamCardFixtureSource;
  }

  const { reads, postId, context, source }: Props = $props();

  const card = $derived(source(postId).card);
  const label = $derived(card === undefined ? null : streamLabel(card, context));
  const read = {
    get card() {
      return card;
    },
    get label() {
      return label;
    },
    get settled() {
      return source(postId).settled;
    },
  };

  onDestroy(untrack(() => reads.register(postId, read)));
</script>
