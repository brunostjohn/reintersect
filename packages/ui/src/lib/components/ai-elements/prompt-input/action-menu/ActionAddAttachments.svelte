<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { getAttachmentsContext } from "#lib/components/ai-elements/prompt-input/context/attachments.svelte.js";
  import ActionMenuItem from "#lib/components/ai-elements/prompt-input/action-menu/ActionMenuItem.svelte";
  import ImageIcon from "@lucide/svelte/icons/image";
  import { cn } from "#lib/utils.js";

  interface Props {
    onSelect?: () => void;
    label?: string;
    class?: string;
  }

  let {
    onSelect,
    label = m.common_actions_add_photos_or_files(),
    class: className,
    ...props
  }: Props = $props();

  let attachments = getAttachmentsContext();

  let handleSelect = (e: Event) => {
    e.preventDefault();
    onSelect?.();
    attachments.openFileDialog();
  };
</script>

<ActionMenuItem class={cn("gap-2", className)} onSelect={handleSelect} {...props}>
  <ImageIcon class="size-4" />
  {label}
</ActionMenuItem>
