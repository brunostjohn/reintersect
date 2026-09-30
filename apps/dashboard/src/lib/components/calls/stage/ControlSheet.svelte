<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { Drawer } from "@reintersect/ui";

  type Choose = (action: () => void) => void;

  interface Props {
    title: string;
    trigger: Snippet<[Record<string, unknown>]>;
    children: Snippet<[Choose]>;
  }

  const { title, trigger, children }: Props = $props();

  let open = $state(false);
  let afterClose = $state<(() => void) | null>(null);

  const choose: Choose = (action) => {
    afterClose = action;
    open = false;
  };

  const runAfterClose = () => {
    const action = afterClose;

    afterClose = null;
    if (action) queueMicrotask(action);
  };
</script>

<Drawer.Root bind:open>
  <Drawer.Trigger>
    {#snippet child({ props })}
      {@render trigger(props)}
    {/snippet}
  </Drawer.Trigger>

  <Drawer.Content
    class="max-h-[85dvh] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    onClosed={runAfterClose}
  >
    <Drawer.Title class="sr-only">{title}</Drawer.Title>
    <Drawer.Description class="sr-only">{m.ui_action_sheet_description()}</Drawer.Description>
    <div class="min-h-0 overflow-y-auto overscroll-contain pt-4">{@render children(choose)}</div>
  </Drawer.Content>
</Drawer.Root>
