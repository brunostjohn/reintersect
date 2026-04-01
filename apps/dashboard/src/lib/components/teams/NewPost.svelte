<script lang="ts">
  import { onDestroy, setContext } from "svelte";
  import { UserAvatar } from "$lib/components/ui";
  import { testIdProps } from "$lib/utils";
  import { composerState, composerTeam } from "../composer/composerState.svelte";

  setContext("avatarColor", "bg-muted-foreground/20");

  interface Props {
    teamName: string | undefined;
    teamSlug: string;
  }

  const { teamName, teamSlug }: Props = $props();

  let componentHasFuckedWithComposer = false;

  const handleOpenComposer = () => {
    if (!composerState.hasUserFuckedWithComposer) {
      composerTeam.team = teamSlug;
      componentHasFuckedWithComposer = true;
    }
    composerState.open = true;
  };

  onDestroy(() => {
    if (componentHasFuckedWithComposer && !composerState.hasUserFuckedWithComposer) {
      composerTeam.team = null;
    }
  });
</script>

<div class="w-full rounded-xl border p-4 transition-all">
  <div class="flex gap-2">
    <UserAvatar />
    <button
      {...testIdProps("circleComposerButton")}
      type="button"
      class="flex w-full items-center justify-start rounded-full bg-muted/70 px-4 !outline-none !ring-0 transition-all hover:bg-muted"
      onclick={handleOpenComposer}
    >
      <p class="text-left text-sm text-muted-foreground">
        Start a conversation on {teamName}&apos;s message board...
      </p>
    </button>
  </div>
</div>
