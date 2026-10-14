<script lang="ts">
  import PenLine from "@lucide/svelte/icons/pen-line";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { composerState } from "$lib/components/composer/composerState.svelte";
  import { useActiveConversationsCircle } from "$lib/components/composer/useComposerCircles.svelte";
  import { testIdProps } from "$lib/utils";

  const conversationsCircle = useActiveConversationsCircle();
</script>

{#if conversationsCircle.circleId !== null}
  {@const circleId = conversationsCircle.circleId}
  <Button
    {...testIdProps("circleComposerButtonMobile")}
    type="button"
    aria-label={m.circles_post_preview_new_post()}
    variant="ghost"
    class="size-10 rounded-full p-0 [-webkit-tap-highlight-color:transparent] hover:bg-transparent active:bg-muted"
    onclick={() => composerState.openFrom({ circleId, entrypoint: "circle_topbar" })}
  >
    <PenLine class="size-5" />
  </Button>
{/if}
