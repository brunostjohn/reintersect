<script lang="ts">
  import type { usePrefetchIntent } from "./usePrefetchIntent.svelte";
  import { Command, Sidebar } from "@reintersect/ui";

  interface Props {
    intent: ReturnType<typeof usePrefetchIntent>;
    kind: "sidebar" | "command";
    visible?: boolean;
    onfocusin: (event: FocusEvent) => void;
  }

  let { intent, kind, visible = true, onfocusin }: Props = $props();
</script>

<output data-testid="intent-state">{intent.active}</output>

{#if visible}
  {#if kind === "sidebar"}
    <ul>
      <Sidebar.MenuItem data-testid="intent-target" {onfocusin} {@attach intent.attach}>
        <a href="/">Person</a>
      </Sidebar.MenuItem>
    </ul>
  {:else}
    <Command.Root>
      <Command.Item value="person" data-testid="intent-target" {onfocusin} {@attach intent.attach}>
        Person
      </Command.Item>
    </Command.Root>
  {/if}
{/if}
