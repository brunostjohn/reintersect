<script lang="ts">
  import type { OffRecordToggle } from "./offRecordToggle.svelte";
  import Ear from "@lucide/svelte/icons/ear";
  import EarOff from "@lucide/svelte/icons/ear-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import { PILL_SURFACE } from "./controlStyles";

  interface Props {
    offRecord: OffRecordToggle;
  }

  const { offRecord }: Props = $props();

  const FIRST_LINE = "flex h-5 shrink-0 items-center";
</script>

<Dropdown.Root>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon"
        aria-label={m.calls_stage_more()}
        class={cn(
          PILL_SURFACE,
          "size-12 rounded-full hover:bg-muted hover:text-primary data-[state=open]:bg-muted dark:hover:bg-card-foreground/20 dark:data-[state=open]:bg-card-foreground/20",
        )}
      >
        <Ellipsis class="!size-5" />
      </Button>
    {/snippet}
  </Dropdown.Trigger>

  <Dropdown.Content side="top" align="end" sideOffset={10}>
    <Dropdown.Item
      class="items-start gap-2"
      disabled={offRecord.pending}
      onSelect={() => void offRecord.toggle()}
    >
      <span class={FIRST_LINE}>
        {#if offRecord.off}
          <Ear />
        {:else}
          <EarOff />
        {/if}
      </span>
      <span class="flex flex-col">
        <span>
          {offRecord.off ? m.calls_stage_on_record_go() : m.calls_stage_off_record_go()}
        </span>
        <span class="text-muted-foreground">
          {offRecord.off ? m.calls_stage_on_record_go_hint() : m.calls_stage_off_record_go_hint()}
        </span>
      </span>
    </Dropdown.Item>
  </Dropdown.Content>
</Dropdown.Root>
