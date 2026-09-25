<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { composerState } from "$lib/components/composer/composerState.svelte";
  import { UserAvatar } from "$lib/components/ui";
  import { testIdProps } from "$lib/utils";

  interface Props {
    circleName: string | undefined;
    circleId: string | undefined;
  }

  const { circleName, circleId }: Props = $props();

  const handleOpenComposer = () => {
    composerState.openFrom({ circleId, entrypoint: "circle_post_box" });
  };
</script>

<div class="hidden w-full rounded-xl border p-3 transition-all md:block md:p-4">
  <div class="flex gap-2">
    <UserAvatar sizes="(min-width: 640px) 40px, 36px" class="size-9 sm:size-10" />
    <button
      {...testIdProps("circleComposerButton")}
      type="button"
      class="flex min-w-0 flex-1 items-center justify-start rounded-full bg-muted/70 px-4 !outline-none !ring-0 transition-all hover:bg-muted"
      disabled={!circleId}
      onclick={handleOpenComposer}
    >
      <p class="truncate text-left text-xs text-muted-foreground sm:text-sm">
        {m.circles_new_post_prompt({ circleName: circleName ?? "" })}
      </p>
    </button>
  </div>
</div>
