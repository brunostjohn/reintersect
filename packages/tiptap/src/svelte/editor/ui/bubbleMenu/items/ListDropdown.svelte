<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { Component } from "svelte";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import List from "@lucide/svelte/icons/list";
  import ListOrdered from "@lucide/svelte/icons/list-ordered";
  import { cn, Dropdown, toggleVariants } from "@reintersect/ui";
  import { watch } from "runed";
  import { debounce } from "#svelte/editor/debounce.ts";

  interface ListDropdownProps {
    editor: Editor | null;
  }

  type ListType = "bulletList" | "orderedList";

  interface ListOption {
    label: string;
    type: ListType;
    icon: Component;
  }

  const options: ListOption[] = [
    { label: "Bulleted list", type: "bulletList", icon: List },
    { label: "Numbered list", type: "orderedList", icon: ListOrdered },
  ];

  const { editor }: ListDropdownProps = $props();

  let open = $state(false);
  let selectedRange = $state<{ from: number; to: number } | null>(null);
  let activeType = $state<ListType | null>(null);
  const activeOption = $derived(options.find((option) => option.type === activeType));

  watch(
    () => editor,
    () => {
      if (!editor) return;

      const updateActiveType = debounce(() => {
        if (editor.isActive("bulletList")) {
          activeType = "bulletList";
          return;
        }

        if (editor.isActive("orderedList")) {
          activeType = "orderedList";
          return;
        }

        activeType = null;
      }, 100);

      updateActiveType();

      editor.on("selectionUpdate", updateActiveType);
      editor.on("transaction", updateActiveType);

      return () => {
        editor.off("selectionUpdate", updateActiveType);
        editor.off("transaction", updateActiveType);
        updateActiveType.cancel();
      };
    },
  );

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

  const applyList = (option: ListOption) => {
    const chain = editor?.chain().focus();

    if (!chain) return;

    if (selectedRange) {
      chain.setTextSelection(selectedRange);
    }

    if (option.type === "bulletList") {
      chain.toggleBulletList().run();
      return;
    }

    chain.toggleOrderedList().run();
  };

  const selectList = (event: Event, option: ListOption) => {
    event.preventDefault();
    applyList(option);
    open = false;
  };

  const selectListFromKeyboard = (event: KeyboardEvent, option: ListOption) => {
    if (!(event.key === "Enter" || event.key === " ")) return;

    selectList(event, option);
  };
</script>

<Dropdown.Root bind:open>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        aria-label="List style"
        onpointerdown={(event) => handleTriggerPointerDown(event, props)}
        class={cn(
          toggleVariants({ variant: "default" }),
          "h-7 gap-1 rounded-lg px-2 text-sm font-semibold hover:bg-muted/50 hover:text-primary",
          activeType && "bg-accent text-accent-foreground",
        )}
      >
        {#if activeOption}
          <activeOption.icon class="size-4" />
        {:else}
          <List class="size-4" />
        {/if}
        <ChevronDown class="size-3" />
      </button>
    {/snippet}
  </Dropdown.Trigger>
  <Dropdown.Content
    align="start"
    class="w-56 rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-1.5 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
    portalProps={{ disabled: true }}
  >
    {#each options as option (option.type)}
      <Dropdown.Item
        onpointerdown={(event) => selectList(event, option)}
        onkeydown={(event) => selectListFromKeyboard(event, option)}
        class="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium data-[highlighted]:bg-muted/50 data-[highlighted]:text-primary"
      >
        <span class="flex items-center gap-2">
          <option.icon class="size-4 text-muted-foreground" />
          {option.label}
        </span>
        {#if option.type === activeType}
          <Check class="size-4 text-muted-foreground" />
        {/if}
      </Dropdown.Item>
    {/each}
  </Dropdown.Content>
</Dropdown.Root>
