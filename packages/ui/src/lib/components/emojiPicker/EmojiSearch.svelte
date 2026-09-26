<script lang="ts">
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Input, Tooltip } from "../ui";

  interface Props {
    value?: string;
  }

  let { value = $bindable("") }: Props = $props();

  const isEmpty = $derived(!value?.trim()?.length);
</script>

<div class="sticky top-0 z-30 p-2">
  <div class="mx-auto px-1">
    <div
      class="mx-auto flex items-center rounded-md border bg-background/50 px-3 backdrop-blur-xl backdrop-saturate-150"
    >
      <Search class="size-4 text-muted-foreground" />
      <Input
        type="text"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck={false}
        enterkeyhint="search"
        placeholder={m.ui_emoji_picker_search_placeholder()}
        bind:value
        class="!border-none bg-transparent !shadow-none !outline-none !outline-0 !outline-transparent !ring-0 !ring-transparent focus-within:outline-none focus-within:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
      />
      {#if !isEmpty}
        <Tooltip.Root delayDuration={700}>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <button
                {...props}
                type="button"
                class="aspect-square rounded-md p-1 transition-all hover:bg-muted"
                onclick={() => (value = "")}
              >
                <X class="size-4 text-muted-foreground" />
              </button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom">{m.ui_emoji_picker_clear()}</Tooltip.Content>
        </Tooltip.Root>
      {/if}
    </div>
  </div>
</div>
