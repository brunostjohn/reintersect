<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { cn, Dropdown, toggleVariants } from "@reintersect/ui";
  import { watch } from "runed";
  import { debounce } from "#svelte/editor/debounce.ts";

  interface HeadingDropdownProps {
    editor: Editor | null;
  }

  interface TextStyleOption {
    label: string;
    level?: 1 | 2 | 3;
    shortcut: string;
  }

  const options: TextStyleOption[] = [
    { label: "Regular text", shortcut: "0" },
    { label: "Heading 1", level: 1, shortcut: "1" },
    { label: "Heading 2", level: 2, shortcut: "2" },
    { label: "Heading 3", level: 3, shortcut: "3" },
  ];

  const { editor }: HeadingDropdownProps = $props();

  let open = $state(false);
  let selectedRange = $state<{ from: number; to: number } | null>(null);
  let activeLevel = $state<0 | 1 | 2 | 3>(0);
  const activeOption = $derived(
    options.find((option) => (option.level ?? 0) === activeLevel) ?? options[0],
  );

  watch(
    () => editor,
    () => {
      if (!editor) return;

      const updateActiveLevel = debounce(() => {
        if (editor.isActive("heading", { level: 1 })) {
          activeLevel = 1;
          return;
        }

        if (editor.isActive("heading", { level: 2 })) {
          activeLevel = 2;
          return;
        }

        if (editor.isActive("heading", { level: 3 })) {
          activeLevel = 3;
          return;
        }

        activeLevel = 0;
      }, 100);

      updateActiveLevel();

      editor.on("selectionUpdate", updateActiveLevel);
      editor.on("transaction", updateActiveLevel);

      return () => {
        editor.off("selectionUpdate", updateActiveLevel);
        editor.off("transaction", updateActiveLevel);
        updateActiveLevel.cancel();
      };
    },
  );

  const applyTextStyle = (option: TextStyleOption) => {
    const chain = editor?.chain().focus();

    if (!chain) return;

    if (selectedRange) {
      chain.setTextSelection(selectedRange);
    }

    if (option.level) {
      chain.toggleHeading({ level: option.level }).run();
      return;
    }

    chain.setParagraph().run();
  };

  const saveEditorSelection = () => {
    const selection = editor?.state.selection;

    if (!selection || selection.empty) return;

    selectedRange = { from: selection.from, to: selection.to };
  };

  const handleTriggerPointerDown = (event: PointerEvent, props: Record<string, unknown>) => {
    saveEditorSelection();

    const { onpointerdown } = props;
    if (typeof onpointerdown === "function") {
      onpointerdown(event);
    }
  };

  const selectTextStyle = (event: Event, option: TextStyleOption) => {
    event.preventDefault();
    applyTextStyle(option);
    open = false;
  };

  const selectTextStyleFromKeyboard = (event: KeyboardEvent, option: TextStyleOption) => {
    if (!(event.key === "Enter" || event.key === " ")) return;

    selectTextStyle(event, option);
  };
</script>

<Dropdown.Root bind:open>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        aria-label="Text style"
        onpointerdown={(event) => handleTriggerPointerDown(event, props)}
        class={cn(
          toggleVariants({ variant: "default" }),
          "h-7 gap-1 rounded-lg px-2 text-sm font-semibold hover:bg-muted/50 hover:text-primary",
        )}
      >
        {activeOption.level ? `H${activeOption.level}` : "Aa"}
        <ChevronDown class="size-3" />
      </button>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content
    align="start"
    class="w-64 rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-1.5 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
    portalProps={{ disabled: true }}
  >
    {#each options as option (option.label)}
      <Dropdown.Item
        onpointerdown={(event) => selectTextStyle(event, option)}
        onkeydown={(event) => selectTextStyleFromKeyboard(event, option)}
        class="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium data-[highlighted]:bg-muted/50 data-[highlighted]:text-primary"
      >
        <span>{option.label}</span>
        <span class="flex items-center gap-1 text-muted-foreground">
          {#if (option.level ?? 0) === activeLevel}
            <Check class="size-4" />
          {/if}
          <kbd class="rounded border bg-muted/50 px-1.5 py-0.5 text-xs">⌘</kbd>
          <kbd class="rounded border bg-muted/50 px-1.5 py-0.5 text-xs">⌥</kbd>
          <kbd class="rounded border bg-muted/50 px-1.5 py-0.5 text-xs">{option.shortcut}</kbd>
        </span>
      </Dropdown.Item>
    {/each}
  </Dropdown.Content>
</Dropdown.Root>
