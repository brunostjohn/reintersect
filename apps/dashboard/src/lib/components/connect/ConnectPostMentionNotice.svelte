<script lang="ts">
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { testIdProps } from "$lib/utils";
  import { useCircleConnection } from "./circleConnection.svelte";

  interface Props {
    teamId: string | undefined;
    mentioned: boolean;
  }

  const { teamId, mentioned }: Props = $props();

  const connection = useCircleConnection(() => teamId);
</script>

{#if mentioned && connection.identity?.live}
  <p
    {...testIdProps("connectPostMentionNotice")}
    role="status"
    class="mt-2 flex w-full items-start gap-1.5 px-2 text-xs text-muted-foreground animate-in fade-in-0 slide-in-from-bottom-1 duration-150 motion-reduce:animate-none"
  >
    <Lock class="mt-px size-3.5 shrink-0" aria-hidden="true" />
    <span class="min-w-0 text-pretty">{m.connect_composer_post_mention_notice()}</span>
  </p>
{/if}
