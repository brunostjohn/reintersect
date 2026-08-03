<script lang="ts">
  import PenLine from "@lucide/svelte/icons/pen-line";
  import { Button } from "@reintersect/ui";
  import { composerState } from "$lib/components/composer/composerState.svelte";
  import { useActiveCircle } from "$lib/stores/activeCircle.svelte";
  import { testIdProps } from "$lib/utils";

  const activeCircle = useActiveCircle();

  const handleOpenComposer = () => {
    composerState.openFrom({
      circleId: activeCircle.circleId ?? undefined,
      entrypoint: "circle_topbar",
    });
  };
</script>

<Button
  {...testIdProps("circleComposerButtonMobile")}
  type="button"
  aria-label="New post"
  variant="ghost"
  class="size-10 rounded-full p-0 [-webkit-tap-highlight-color:transparent] hover:bg-transparent active:bg-muted"
  onclick={handleOpenComposer}
>
  <PenLine class="size-5" />
</Button>
