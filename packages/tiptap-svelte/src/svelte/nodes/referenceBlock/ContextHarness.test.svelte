<script lang="ts">
  import type { ReferenceContextData } from "./types";
  import { untrack } from "svelte";
  import { referenceContextsByKey, setReferenceHost } from "./referenceHost";
  import { useReferenceContext } from "./useReferenceContext.svelte.ts";

  interface Props {
    hosted: boolean;
    hostKey?: string;
    rows?: ReadonlyArray<ReferenceContextData>;
    externalRef: string | undefined;
  }

  const { hosted, hostKey = "post", rows = [], externalRef }: Props = $props();

  let current = $state.raw(untrack(() => rows));

  if (untrack(() => hosted)) {
    setReferenceHost(() => ({
      postId: "post_1",
      hostKey,
      contexts: () => referenceContextsByKey(current),
    }));
  }

  const context = useReferenceContext(() => externalRef);

  export const deliver = (next: ReadonlyArray<ReferenceContextData>) => {
    current = next;
  };
</script>

<output data-row={context.row?.externalRef ?? ""}>{context.row?.line ?? ""}</output>
