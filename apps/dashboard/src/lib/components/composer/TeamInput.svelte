<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { Command, type CommandRef } from "@reintersect/ui";
  import { useZeroQuery } from "$lib/components/zero";
  import { useTippy } from "$lib/hooks";

  interface Props {
    onSelect: (slug: string) => void;
    onArrowDownToNext?: () => void;
  }

  const { onSelect, onArrowDownToNext }: Props = $props();

  let contentRef: HTMLDivElement = $state(null)!;
  let inputRef: HTMLInputElement = $state(null)!;
  let inputContent = $state("");

  const { tippy, ref } = useTippy(() => ({
    content: contentRef,
    placement: "bottom-start",
    trigger: "manual",
    interactive: true,
  }));

  let show = $state(false);
  $effect(() => {
    if (!(ref.current && contentRef)) return;

    if (inputContent.trim().length < 1 && show) {
      ref.current.hide();
      show = false;
    }

    if (inputContent.trim().length > 0 && !show) {
      ref.current.show();
      show = true;
    }
  });

  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());

  let commandRef: CommandRef = $state(null)!;

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      if (!show && onArrowDownToNext) {
        e.preventDefault();
        e.stopPropagation();
        onArrowDownToNext();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      commandRef.updateSelectedByItem(1);
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      commandRef.updateSelectedByItem(-1);
    }

    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();

      const allItems = commandRef.getValidItems();
      const selectedItem = allItems.find(
        (item) => "commandItem" in item.dataset && "selected" in item.dataset,
      );

      selectedItem?.click();
    }
  };

  const handleItemSelected = (slug: string) => {
    onSelect(slug);
  };

  export const focus = () => {
    inputRef.focus();
  };
</script>

<input
  {@attach tippy}
  type="text"
  bind:this={inputRef}
  class="mx-4 mb-2 mt-4 bg-transparent !outline-none"
  placeholder="Which Circle do you want to start a conversation in?"
  bind:value={inputContent}
  onkeydown={handleKeyDown}
>

<div
  bind:this={contentRef}
  class="rounded-lg border bg-opacity-50 p-2 backdrop-blur-lg backdrop-saturate-150"
>
  <Command.Root loop bind:commandRef class="bg-opacity-50 backdrop-blur-lg backdrop-saturate-150">
    <Command.Input bind:value={inputContent} renderNothing>
      {#snippet child({ props })}
        <input {...props} class="hidden">
      {/snippet}
    </Command.Input>
    <Command.List>
      <Command.Empty class="p-4">No results found.</Command.Empty>
      {#if circlesQuery.current}
        {#each circlesQuery.current as team (team?.team?.id)}
          <Command.Item
            value={team?.team?.slug}
            onSelect={() => handleItemSelected(team?.team?.slug ?? "")}
          >
            <span>{team?.team?.emoji}</span>
            <p>{team?.team?.name}</p>
          </Command.Item>
        {/each}
      {/if}
    </Command.List>
  </Command.Root>
</div>
