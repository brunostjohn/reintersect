<script lang="ts">
  import { onDestroy } from "svelte";
  import { UserAvatar } from "$lib/components/ui";
  import { testIdProps } from "$lib/utils";
  import { composerState, composerTeam } from "../composer/composerState.svelte";

  interface Props {
    teamName: string | undefined;
    teamId: string | undefined;
  }

  const { teamName, teamId }: Props = $props();

  let componentHasFuckedWithComposer = false;

  const handleOpenComposer = () => {
    if (!composerState.hasUserFuckedWithComposer) {
      composerTeam.team = teamId ?? null;
      componentHasFuckedWithComposer = true;
    }

    composerState.openFrom({ circleId: teamId, entrypoint: "circle_post_box" });
  };

  onDestroy(() => {
    if (componentHasFuckedWithComposer && !composerState.hasUserFuckedWithComposer) {
      composerTeam.team = null;
    }
  });
</script>

<div class="hidden w-full rounded-xl border p-3 transition-all md:block md:p-4">
  <div class="flex gap-2">
    <UserAvatar class="size-9 sm:size-10" />
    <button
      {...testIdProps("circleComposerButton")}
      type="button"
      class="flex min-w-0 flex-1 items-center justify-start rounded-full bg-muted/70 px-4 !outline-none !ring-0 transition-all hover:bg-muted"
      disabled={!teamId}
      onclick={handleOpenComposer}
    >
      <p class="truncate text-left text-xs text-muted-foreground sm:text-sm">
        Start a conversation on {teamName}&apos;s message board...
      </p>
    </button>
  </div>
</div>
