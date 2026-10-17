<script lang="ts">
  import type { ProactiveMessage } from "$lib/components/circleChat/types";
  import type { ProactiveCitation as Citation } from "./machineRows";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import { proactiveCitations } from "./machineRows";
  import ProactiveCitation from "./ProactiveCitation.svelte";
  import ProactiveFeedback from "./ProactiveFeedback.svelte";

  interface Props {
    proactive: ProactiveMessage;
    text: string;
    live: boolean;
    citations?: ReadonlyArray<Citation>;
    announce?: boolean;
    class?: string;
  }

  const {
    proactive,
    text,
    live,
    citations: given,
    announce = false,
    class: className,
  }: Props = $props();

  const citations = $derived(given ?? proactiveCitations(proactive));
</script>

<div
  class={cn("@container/proactive flow-root min-w-0", className)}
  data-proactive={proactive.case}
>
  <ProactiveFeedback {proactive} class="float-right -mb-1 -mr-1 -mt-0.5 ml-2" />

  <MachineText wrap {announce} class="text-[13px] leading-5">{text}</MachineText>

  {#if citations.length > 0}
    <ul
      class="clear-both mt-1 flex min-w-0 flex-col items-start"
      aria-label={m.circle_chat_machine_proactive_sources()}
    >
      {#each citations as citation (citation.key)}
        <li class="flex min-w-0 max-w-full">
          <ProactiveCitation {citation} {live} />
        </li>
      {/each}
    </ul>
  {/if}
</div>
