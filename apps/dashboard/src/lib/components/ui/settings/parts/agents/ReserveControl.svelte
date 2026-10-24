<script lang="ts">
  import type { ModelShareReserve } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { MODEL_SHARE_RESERVE_PERCENTS } from "@reintersect/effect/schema";
  import { ToggleGroup } from "@reintersect/ui";
  import { Array, Option } from "effect";

  interface Props {
    value: ModelShareReserve;
    onChange: (value: ModelShareReserve) => void;
  }

  const { value, onChange }: Props = $props();

  const id = $props.id();

  const pick = (next: string) => {
    const percent = Array.findFirst(
      MODEL_SHARE_RESERVE_PERCENTS,
      (option) => String(option) === next,
    );

    if (Option.isSome(percent)) onChange(percent.value);
  };
</script>

<div class="space-y-2">
  <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <span id="{id}-label" class="text-sm font-medium"
      >{m.settings_agents_pool_reserve_label()}</span
    >
    <ToggleGroup.Root
      type="single"
      bind:value={() => String(value), pick}
      aria-labelledby="{id}-label"
      aria-describedby="{id}-hint"
      class="gap-0.5 rounded-lg bg-muted p-0.5"
    >
      {#each MODEL_SHARE_RESERVE_PERCENTS as percent (percent)}
        <ToggleGroup.Item
          value={String(percent)}
          class="h-7 min-w-14 rounded-md px-2.5 text-[13px] tabular-nums text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:ring-1 data-[state=on]:ring-border"
        >
          {m.settings_agents_pool_reserve_option({ percent })}
        </ToggleGroup.Item>
      {/each}
    </ToggleGroup.Root>
  </div>
  <p id="{id}-hint" class="text-[13px] text-muted-foreground">
    {m.settings_agents_pool_reserve_hint()}
  </p>
</div>
