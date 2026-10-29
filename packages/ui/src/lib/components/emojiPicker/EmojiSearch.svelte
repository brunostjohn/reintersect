<script lang="ts">
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Input } from "#lib/components/ui/input/index.js";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";

  interface Props {
    value?: string;
    placeholder?: string;
  }

  let { value = $bindable(""), placeholder = m.ui_emoji_picker_search_placeholder() }: Props =
    $props();

  const isEmpty = $derived(!value?.trim()?.length);
</script>

<div class="p-2">
  <div class="mx-auto px-1">
    <div
      class="mx-auto flex items-center rounded-md border bg-background/50 px-3 backdrop-blur-xl backdrop-saturate-150 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring"
    >
      <Search class="size-4 text-muted-foreground" />
      <Input
        type="text"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck={false}
        enterkeyhint="search"
        {placeholder}
        aria-label={placeholder}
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
                class="flex size-8 shrink-0 items-center justify-center rounded-md transition-colors motion-reduce:transition-none hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={m.ui_emoji_picker_clear()}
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
