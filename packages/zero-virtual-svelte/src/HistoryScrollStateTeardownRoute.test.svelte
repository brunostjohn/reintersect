<script lang="ts">
  import { HistoryScrollState } from "./useHistoryScrollState.svelte";

  interface Post {
    id: string;
  }

  class QueryDiagnostic {
    #current = $state<Post | undefined>({ id: "one" });

    constructor() {
      $effect.pre(() => () => {
        this.#current = undefined;
      });
    }

    get current(): Post {
      return this.#current as Post;
    }
  }

  const query = new QueryDiagnostic();
  const historyKey = $derived(`post-${query.current.id}`);
  const history = new HistoryScrollState<unknown>(() => historyKey);

  $effect(() => {
    history.current = {
      anchor: { index: 0, kind: "forward", startRow: undefined },
      estimatedTotal: 10,
      hasReachedEnd: false,
      hasReachedStart: true,
      listContextParams: { slug: "a" },
      scrollTop: 10,
    };
  });
</script>
