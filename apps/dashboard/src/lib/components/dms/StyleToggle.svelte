<script lang="ts">
  import type { TiptapController } from "@reintersect/tiptap/svelte";
  import type { Editor } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import { Toggle, Tooltip } from "@reintersect/ui";

  interface Props {
    // LUCIDE HAVENT UPDATED THEIR FUCKING TYPES YET JESUS FUCK ITS BEEN MONTHS
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    icon: any;
    children: Snippet;
    key: string;
    option?: boolean;
    command?: boolean;
    shift?: boolean;
    tiptap: TiptapController;
    getActive?: (editor: Editor) => boolean | undefined;
    onEnable?: ({ editor }: { editor: Editor }) => void;
    onDisable?: ({ editor }: { editor: Editor }) => void;
    onToggle?: ({ editor, pressed }: { editor: Editor; pressed: boolean }) => void;
  }

  const {
    icon: Icon,
    children,
    key,
    option = false,
    command = true,
    shift = false,
    getActive = () => false,
    onEnable = () => {},
    onDisable = () => {},
    onToggle = () => {},
    tiptap,
  }: Props = $props();

  // svelte-ignore state_referenced_locally -- the controller's identity is fixed for the
  // consumer's lifetime; derived() must subscribe during init
  const active = tiptap.derived((editor) => getActive(editor) ?? false);

  const commandKey = "⌘";
  const shiftKey = "⇧";
  const optionKey = "⌥";

  const modifier = $derived(
    (command ? commandKey : "") + (shift ? shiftKey : "") + (option ? optionKey : ""),
  );
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const modifierKey = $derived(modifier + key);
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Toggle
        {...props}
        class="hover:bg-opacity-50 data-[state=on]:bg-opacity-50"
        onPressedChange={(pressed: boolean) => {
          const { editor } = tiptap;
          onToggle({ editor, pressed });
          if (pressed) {
            onEnable({ editor });
          } else {
            onDisable({ editor });
          }
        }}
        pressed={active.current}
      >
        <Icon class="size-4" />
      </Toggle>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="flex flex-col justify-center gap-1 text-center">
    <p>{@render children()}</p>
    <!-- <span class="bg-muted rounded-md px-2 py-1 text-xs">
      {modifierKey}
    </span> -->
  </Tooltip.Content>
</Tooltip.Root>
