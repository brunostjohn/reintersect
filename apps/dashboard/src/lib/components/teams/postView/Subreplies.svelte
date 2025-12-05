<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Separator } from "@reintersect/ui";

  import Subreply from "./Subreply.svelte";

  interface Props {
    replies: NonNullable<NonNullable<ThisPostResult>["comments"][number]["replies"]>;
  }

  const { replies }: Props = $props();
</script>

{#each replies as reply (reply.id)}
  <Separator />
  <Subreply {reply} />
{/each}
