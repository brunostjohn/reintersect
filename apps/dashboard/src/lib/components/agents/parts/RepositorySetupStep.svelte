<script lang="ts">
  import type { RepositorySetupStep } from "./codingActivity";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible } from "@reintersect/ui";
  import { useDisclosure } from "$lib/components/agents/disclosure";
  import { formatElapsed } from "./codingActivity";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";
  import TerminalOutput from "./TerminalOutput.svelte";

  interface Props {
    step: RepositorySetupStep;
    disclosureKey?: string;
  }

  const { step, disclosureKey }: Props = $props();

  const disclosure = useDisclosure(() => disclosureKey);

  const open = $derived(disclosure.intent ?? false);
  const outputPresence = createCollapsiblePresence(() => open);
</script>

<Collapsible.Root
  {open}
  onOpenChange={disclosure.set}
  class="bg-background overflow-hidden rounded-md border"
>
  <Collapsible.Trigger
    class="group/setup-step flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left"
  >
    <code class="text-foreground min-w-0 flex-1 truncate font-mono text-xs" title={step.command}>
      {step.command}
    </code>
    {#if step.durationMilliseconds !== undefined}
      <span
        data-setup-step-duration
        class="text-muted-foreground shrink-0 font-mono text-[11px] leading-4 tabular-nums"
      >
        {formatElapsed(step.durationMilliseconds)}
      </span>
    {/if}
    {#if step.state === "running"}
      <span
        data-setup-step-running
        class="text-muted-foreground flex shrink-0 items-center gap-1 text-[11px] leading-4 font-semibold"
      >
        <LoaderCircle class="size-3 motion-safe:animate-spin" aria-hidden="true" />
        {m.common_status_running()}
      </span>
    {:else if step.state === "failed"}
      <span
        data-setup-step-failed
        class="bg-destructive/10 text-destructive shrink-0 rounded-full px-1.5 text-[11px] leading-4 font-semibold"
      >
        {m.common_status_failed()}
      </span>
    {/if}
    <ChevronDownIcon
      class="text-muted-foreground size-3.5 shrink-0 transition-transform group-data-[state=open]/setup-step:rotate-180"
    />
  </Collapsible.Trigger>
  <Collapsible.Content
    class="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden"
  >
    {#if step.output && outputPresence.present}
      <div class="border-t">
        <TerminalOutput output={step.output} />
      </div>
    {/if}
  </Collapsible.Content>
</Collapsible.Root>
