<script lang="ts">
  import { onDestroy, setContext, tick } from "svelte";
  import { UserAvatar } from "$lib/components/ui";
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
    tick().then(() => {
      composerState.open = true;
    });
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
      class="bg-muted/70 hover:bg-muted flex w-full items-center justify-start rounded-full px-4 !outline-none !ring-0 transition-all"
      onclick={handleOpenComposer}
    >
      <p class="text-muted-foreground text-left text-sm">
        Start a conversation on {teamName}&apos;s message board...
      </p>
    </button>
  </div>
</div>
