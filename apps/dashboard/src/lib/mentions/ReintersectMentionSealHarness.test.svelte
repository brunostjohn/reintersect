<script lang="ts">
  import { getAllContexts } from "svelte";
  import { provideReintersectMention, sealMentionPinnedItems } from "./reintersectMention.svelte";

  interface Props {
    onCaptured: (captured: {
      before: Map<unknown, unknown>;
      provided: Map<unknown, unknown>;
      sealed: Map<unknown, unknown>;
    }) => void;
  }

  const { onCaptured }: Props = $props();

  const before = new Map(getAllContexts());
  provideReintersectMention({ surface: "reply" });
  const provided = new Map(getAllContexts());
  sealMentionPinnedItems();
  const sealed = new Map(getAllContexts());

  // svelte-ignore state_referenced_locally
  onCaptured({ before, provided, sealed });
</script>
