<script lang="ts">
  import type { ConnectorHistoryDays } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { importWindowForPlan } from "@reintersect/effect/schema";
  import { COMPACT_MENU_CONTENT_CLASS, cn, Select } from "@reintersect/ui";

  const HISTORY_OPTIONS = [30, 90, 365] as const;
  const BILLING_HREF = "/settings/workspace/billing";
  const ITEM_CLASS =
    "rounded-lg py-1.5 pl-8 pr-2 text-[13px] font-normal leading-5 text-primary transition-colors data-[highlighted]:bg-muted/50 data-[highlighted]:text-primary max-md:min-h-10 max-md:py-2.5 max-md:text-base";

  interface Props {
    value: ConnectorHistoryDays;
    paid: boolean;
    onchange: (days: ConnectorHistoryDays) => void;
  }

  const { value, paid, onchange }: Props = $props();

  const allowedDays = $derived(importWindowForPlan(paid));
  const options = $derived(
    HISTORY_OPTIONS.map((days) => ({ days, allowed: allowedDays.includes(days) })),
  );

  const choose = (next: string) => {
    const days = HISTORY_OPTIONS.find((option) => String(option) === next);

    if (days === undefined || days === value) return;
    if (!allowedDays.includes(days)) return;

    onchange(days);
  };
</script>

<Select.Root type="single" value={String(value)} onValueChange={choose}>
  <Select.Trigger
    aria-label={m.common_labels_import_history()}
    class="h-7 w-auto gap-1 rounded-full border-border/70 bg-transparent px-2.5 py-0 text-xs font-normal tabular-nums text-muted-foreground shadow-none transition-colors hover:bg-muted/50 [&>svg]:size-3"
  >
    {m.settings_circle_history_select_trigger({ days: value })}
  </Select.Trigger>
  <Select.Content align="end" class={cn(COMPACT_MENU_CONTENT_CLASS, "min-w-44 p-1")}>
    <Select.Group>
      <Select.GroupHeading
        class="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
      >
        {m.common_labels_import_history()}
      </Select.GroupHeading>
      {#each options as option (option.days)}
        <Select.Item value={String(option.days)} disabled={!option.allowed} class={ITEM_CLASS}>
          <span class="truncate">{m.common_time_days_plain({ days: option.days })}</span>
          {#if !option.allowed}
            <span class="ml-auto shrink-0 pl-2 text-[11px] text-muted-foreground"
              >{m.settings_circle_history_select_paid_plans()}</span
            >
          {/if}
        </Select.Item>
      {/each}
    </Select.Group>

    {#if !paid}
      <Select.Separator />
      <a
        href={BILLING_HREF}
        class="block px-2 pb-1 pt-0.5 text-[11px] leading-tight text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
      >
        {m.settings_circle_history_select_see_plans()}
      </a>
    {/if}
  </Select.Content>
</Select.Root>
