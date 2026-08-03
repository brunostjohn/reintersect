<script lang="ts" generics="T extends string">
  import type { Component } from "svelte";
  import { COMPACT_MENU_CONTENT_CLASS, cn, Select } from "@reintersect/ui";

  interface PreferenceOption {
    value: T;
    label: string;
    icon?: Component;
  }

  interface Props {
    label: string;
    description: string;
    value: T;
    options: readonly PreferenceOption[];
    onChange: (value: T) => void;
  }

  const { label, description, value, options, onChange }: Props = $props();

  const ITEM_CLASS =
    "rounded-lg py-1.5 pl-8 pr-2 text-xs font-normal leading-5 text-primary transition-colors data-[highlighted]:bg-muted/50 data-[highlighted]:text-primary max-md:min-h-10 max-md:py-2.5 max-md:text-base [&_svg]:size-3.5 max-md:[&_svg]:size-5";

  const selectedOption = $derived(options.find((option) => option.value === value));

  const handleValueChange = (nextValue: string) => {
    const next = options.find((option) => option.value === nextValue);
    if (!next || next.value === value) return;

    onChange(next.value);
  };
</script>

<div class="flex items-center gap-4 px-4 py-4 sm:px-5">
  <div class="min-w-0 flex-1">
    <p class="text-sm font-medium">{label}</p>
    <p class="mt-px text-[13px] text-muted-foreground">{description}</p>
  </div>
  <div class="shrink-0">
    <Select.Root type="single" {value} onValueChange={handleValueChange}>
      <Select.Trigger
        aria-label={label}
        class="h-9 w-auto max-w-none gap-2 overflow-hidden border-0 bg-secondary px-2.5 py-0 text-[13px] font-medium text-secondary-foreground shadow-none transition-colors hover:bg-secondary/80 focus:ring-2 focus:ring-ring focus:ring-offset-0"
      >
        <div class="flex items-center gap-2 overflow-hidden">
          {#if selectedOption?.icon}
            <selectedOption.icon class="size-3.5 text-muted-foreground" strokeWidth={1.75} />
          {/if}
          <span>{selectedOption?.label}</span>
        </div>
      </Select.Trigger>
      <Select.Content class={cn(COMPACT_MENU_CONTENT_CLASS, "min-w-44 p-0")}>
        {#each options as option (option.value)}
          <Select.Item value={option.value} class={ITEM_CLASS}>
            <div class="flex items-center gap-2">
              {#if option.icon}
                <option.icon strokeWidth={1.75} />
              {/if}
              <span>{option.label}</span>
            </div>
          </Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  </div>
</div>
