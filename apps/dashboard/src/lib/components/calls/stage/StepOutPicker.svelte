<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { COMPACT_MENU_CONTENT_CLASS, cn, Drawer, Popover } from "@reintersect/ui";
  import StepOutForm from "./StepOutForm.svelte";

  interface Props {
    open?: boolean;
    phone: boolean;
    anchor: HTMLElement | null;
    now?: () => number;
    onStepOut: (untilMs: number) => void;
  }

  let { open = $bindable(false), phone, anchor, now, onStepOut }: Props = $props();

  const choose = (untilMs: number) => {
    open = false;
    onStepOut(untilMs);
  };
</script>

{#if phone}
  <Drawer.Root bind:open>
    <Drawer.Content>
      <Drawer.Title class="sr-only">{m.calls_away_step_out()}</Drawer.Title>
      <StepOutForm {now} onStepOut={choose} class="px-4 pb-6 pt-2" />
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open>
    <Popover.Content
      customAnchor={anchor}
      side="top"
      align="end"
      sideOffset={10}
      collisionPadding={8}
      aria-label={m.calls_away_step_out()}
      class={cn(COMPACT_MENU_CONTENT_CLASS, "w-72 p-2")}
    >
      <StepOutForm {now} onStepOut={choose} />
    </Popover.Content>
  </Popover.Root>
{/if}
