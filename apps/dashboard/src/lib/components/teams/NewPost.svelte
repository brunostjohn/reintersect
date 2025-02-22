<script lang="ts">
  import { Tiptap, UserAvatar } from "$lib/components/ui";
  import { ChevronLeft, Ellipsis, FileText, MessageCircleQuestion } from "@reintersect/ui/icons";
  import { setContext } from "svelte";
  import UnderPostButton from "./UnderPostButton.svelte";
  import { Button } from "@reintersect/ui";

  setContext("avatarColor", "bg-muted-foreground/20");

  interface Props {
    teamName: string;
  }

  const { teamName }: Props = $props();

  let composerMode = $state(true);
</script>

<div class="bg-muted w-full rounded-xl p-4">
  {#if !composerMode}
    <div class="flex gap-2">
      <UserAvatar />
      <button
        class="bg-muted-foreground/20 hover:bg-muted-foreground/30 flex w-full items-center justify-start rounded-full px-4 transition-all"
        onclick={() => (composerMode = true)}
      >
        <p class="text-muted-foreground text-sm">
          Start a post for {teamName}&apos;s message board...
        </p>
      </button>
    </div>
    <div class="mt-4 flex items-center justify-around">
      <UnderPostButton
        title="Ask a question"
        icon={MessageCircleQuestion}
        iconClass="text-blue-300"
      />
      <UnderPostButton title="Create a document" icon={FileText} iconClass="text-green-300" />
      <UnderPostButton title="More" icon={Ellipsis} iconClass="text-red-300" />
    </div>
  {:else}
    <div class="mb-4 flex items-center justify-between">
      <button
        class="text-muted-foreground hover:text-primary -ml-1 flex items-center gap-1 text-sm transition-all"
        onclick={() => (composerMode = false)}
      >
        <ChevronLeft class="h-4 w-4" /> Go back
      </button>
      <Button
        class="bg-muted-foreground/30 hover:bg-muted-foreground/40 h-fit !py-2 leading-none tracking-tighter"
        variant="secondary"
        >Post
      </Button>
    </div>
    <input
      class="mx-4 mb-2 w-full bg-transparent text-3xl font-bold !outline-none !ring-0 placeholder:text-3xl placeholder:font-bold"
      type="text"
      placeholder="What is this post about?"
    />
    <div class="mb-6 mr-4 flex gap-2">
      <Tiptap />
    </div>
  {/if}
</div>
