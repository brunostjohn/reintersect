<script lang="ts">
  import type { Snippet } from "svelte";
  import type { EmojiPick } from "$lib/customEmoji";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, Popover, useIsPhone } from "@reintersect/ui";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";
  import { reactionKeyForPick } from "$lib/customEmoji";

  interface Props {
    children: Snippet;
    open?: boolean;
    teamId?: string | null;
    onReactionSelect?: (reactionKey: string) => void;
    onOpenChange?: (open: boolean) => void;
  }

  let {
    children,
    open = $bindable(false),
    teamId = null,
    onReactionSelect = () => {},
    onOpenChange = () => {},
  }: Props = $props();

  const isPhone = useIsPhone();

  const handlePick = (pick: EmojiPick) => {
    open = false;
    onReactionSelect(reactionKeyForPick(pick));
  };
</script>

<Popover.Root bind:open {onOpenChange}>
  {@render children()}
  {#if isPhone.current}
    <Drawer.Root bind:open>
      <Drawer.Content class="max-h-[90dvh]">
        <Drawer.Title class="sr-only">{m.circles_reaction_picker_title()}</Drawer.Title>
        <div class="overflow-y-auto px-2 pb-0 pt-6">
          <div class="w-full max-w-full overflow-x-hidden">
            <WorkspaceEmojiPicker fullWidth surface="reaction" {teamId} onPick={handlePick} />
          </div>
        </div>
      </Drawer.Content>
    </Drawer.Root>
  {:else}
    <Popover.Content
      class="w-fit p-0"
      onOpenAutoFocus={(e) => {
        e.preventDefault();
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
      }}
    >
      <WorkspaceEmojiPicker surface="reaction" {teamId} onPick={handlePick} />
    </Popover.Content>
  {/if}
</Popover.Root>
