<script lang="ts">
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ListFilter from "@lucide/svelte/icons/list-filter";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { withExternalFilter } from "./circlesAllUrl";

  type CirclesFilter = "all" | "external";

  interface Props {
    external: boolean;
    counts: Record<CirclesFilter, number>;
  }

  const { external, counts }: Props = $props();

  const OPTIONS: ReadonlyArray<CirclesFilter> = ["all", "external"];

  const LABELS: Record<CirclesFilter, () => string> = {
    all: m.common_labels_all,
    external: m.connect_sidebar_section_external,
  };

  const selected = $derived<CirclesFilter>(external ? "external" : "all");
  const selectedLabel = $derived(LABELS[selected]());

  const choose = (option: CirclesFilter) => {
    void goto(withExternalFilter(page.url, option === "external"), {
      replaceState: true,
      noScroll: true,
      keepFocus: true,
    });
  };
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          aria-label={m.circles_all_filter_trigger({ filter: selectedLabel })}
          class={cn(
            "h-8 shrink-0 gap-1.5 rounded-md border border-border/70 px-2.5 text-[13px] font-medium hover:border-border [@media(pointer:coarse)]:h-9",
            external ? "bg-muted text-foreground" : "text-foreground/80",
          )}
        >
          <ListFilter class="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span class="max-w-[9rem] truncate">{selectedLabel}</span>
          <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.circles_all_filter_label()}
    dropdownAlign="end"
    dropdownSideOffset={6}
    dropdownClass="min-w-52"
  >
    <DropdownContextMenu.RadioGroup value={selected}>
      {#each OPTIONS as option (option)}
        <DropdownContextMenu.RadioItem value={option} class="gap-2" onSelect={() => choose(option)}>
          {#snippet children({ checked })}
            <span class="min-w-0 flex-1">{LABELS[option]()}</span>
            {#if counts[option] > 0}
              <span class="text-muted-foreground tabular-nums">{counts[option]}</span>
            {/if}
            <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
          {/snippet}
        </DropdownContextMenu.RadioItem>
      {/each}
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
