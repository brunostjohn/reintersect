<script lang="ts">
  import { UserAvatar } from "$lib/components/ui";
  import { Ellipsis, FileText, MessageCircleQuestion } from "@reintersect/ui/icons";
  import { setContext } from "svelte";
  import UnderPostButton from "./UnderPostButton.svelte";
  import NewPostFields from "./NewPostFields.svelte";

  setContext("avatarColor", "bg-muted-foreground/20");

  interface Props {
    teamName: string;
    teamSlug: string;
  }

  const { teamName, teamSlug }: Props = $props();

  let composerMode = $state(false);
</script>

<div class="w-full rounded-xl bg-muted p-4">
  {#if !composerMode}
    <div class="flex gap-2">
      <UserAvatar />
      <button
        class="flex w-full items-center justify-start rounded-full bg-muted-foreground/20 px-4 transition-all hover:bg-muted-foreground/30"
        onclick={() => (composerMode = true)}
      >
        <p class="text-sm text-muted-foreground">
          Start a post for {teamName}&apos;s message board...
        </p>
      </button>
    </div>
    <!-- <div class="mt-4 flex items-center justify-around">
      <UnderPostButton
        title="Ask a question"
        icon={MessageCircleQuestion}
        iconClass="text-blue-300"
      />
      <UnderPostButton title="Create a document" icon={FileText} iconClass="text-green-300" />
      <UnderPostButton title="More" icon={Ellipsis} iconClass="text-red-300" />
    </div> -->
  {:else}
    <NewPostFields
      onclick={() => (composerMode = false)}
      {teamSlug}
      onsubmit={() => (composerMode = false)}
    />
  {/if}
</div>
