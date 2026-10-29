<script lang="ts">
  import type { StoryComposeState } from "@reintersect/effect/schema";
  import type { StoryListView } from "@reintersect/zero";
  import ArchiveRestore from "@lucide/svelte/icons/archive-restore";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import Link from "@lucide/svelte/icons/link";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { analytics } from "$lib/analytics";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { storyComposeStalled } from "$lib/components/stories/thread/storyCompose";

  interface Props {
    storyId: string;
    filter: StoryListView;
    from: "list" | "timeline";
    compose: StoryComposeState | null;
    ondismiss: (storyId: string) => void;
    onrestore: (storyId: string) => void;
    onretry: (storyId: string) => void;
  }

  const { storyId, filter, from, compose, ondismiss, onrestore, onretry }: Props = $props();

  const stalled = $derived(compose !== null && storyComposeStalled(compose));

  const open = () => {
    analytics.capture("story_opened", { story_id: storyId, from });
    void goto(storyPath(storyId));
  };

  const copyLink = async () => {
    try {
      await copyTextToClipboard(new URL(storyPath(storyId), window.location.origin).toString());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

<DropdownContextMenu.Item onSelect={open}>
  <ArrowUpRight class="mr-2 size-4" />
  <span>{m.common_actions_open()}</span>
</DropdownContextMenu.Item>

<DropdownContextMenu.Item onSelect={() => void copyLink()}>
  <Link class="mr-2 size-4" />
  <span>{m.common_actions_copy_link()}</span>
</DropdownContextMenu.Item>

<DropdownContextMenu.Separator />

{#if stalled}
  <DropdownContextMenu.Item onSelect={() => onretry(storyId)}>
    <RotateCcw class="mr-2 size-4" />
    <span>{m.common_actions_try_again()}</span>
  </DropdownContextMenu.Item>
{/if}

{#if filter === "dismissed"}
  <DropdownContextMenu.Item onSelect={() => onrestore(storyId)}>
    <ArchiveRestore class="mr-2 size-4" />
    <span>{m.stories_row_restore()}</span>
  </DropdownContextMenu.Item>
{:else}
  <DropdownContextMenu.Item onSelect={() => ondismiss(storyId)}>
    <EyeOff class="mr-2 size-4" />
    <span>{m.stories_row_dismiss()}</span>
  </DropdownContextMenu.Item>
{/if}
