<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import LinkIcon from "@lucide/svelte/icons/link";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip, toggleVariants } from "@reintersect/ui";
  import { BUBBLE_MENU_TOOLTIP_CLASS } from "#svelte/editor/ui/bubbleMenu/layer.ts";

  interface LinkProps {
    editor: Editor | null;
    pressed?: boolean;
  }

  const { editor, pressed = false }: LinkProps = $props();

  const createLink = (event: Event) => {
    event.preventDefault();
    editor?.commands.createLinkFromSelection();
  };

  const createLinkFromKeyboard = (event: MouseEvent) => {
    if (event.detail !== 0) return;

    createLink(event);
  };
</script>

<Tooltip.Root delayDuration={500}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        aria-label={m.editor_bubble_create_link()}
        onpointerdown={createLink}
        onclick={createLinkFromKeyboard}
        class={cn(
          toggleVariants({ variant: "default" }),
          "h-7 w-7 min-w-6 p-0 hover:bg-muted/50 hover:text-primary",
          pressed && "bg-accent text-accent-foreground",
        )}
      >
        <LinkIcon class="size-4" />
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content
    sideOffset={8}
    class={cn("flex flex-row items-center gap-2", BUBBLE_MENU_TOOLTIP_CLASS)}
  >
    <p>{m.editor_bubble_create_link()}</p>
    <!-- i18n-ignore: keyboard shortcut -->
    <span class="rounded-sm bg-muted px-1 py-0.5 text-xs text-muted-foreground">⇧⌘K</span>
  </Tooltip.Content>
</Tooltip.Root>
