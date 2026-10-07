<script lang="ts">
  import type { ConnectConversionChoice } from "@reintersect/effect/schema";
  import Hourglass from "@lucide/svelte/icons/hourglass";
  import Signpost from "@lucide/svelte/icons/signpost";
  import ChatPeerGlyph from "@reintersect/connect-svelte/components/ChatPeerGlyph";
  import { m } from "@reintersect/copy/messages";
  import { Button, ReintersectMark } from "@reintersect/ui";
  import ConversionChoiceDialog from "./ConversionChoiceDialog.svelte";
  import {
    CONVERSION_CHOICES,
    CONVERSION_COPY,
    conversionChoiceLabel,
    conversionDeadlineLabel,
  } from "./conversionTransition";
  import { useConversionTransition } from "./conversionTransition.svelte";

  interface Props {
    teamId: string | undefined;
    class?: string;
  }

  const { teamId, class: className }: Props = $props();

  const titleId = $props.id();
  const transition = useConversionTransition(() => teamId);

  let choosing = $state<ConnectConversionChoice>();
</script>

{#if transition.current}
  {@const current = transition.current}
  {@const urgent = current.phase !== "open"}
  {@const deadline = conversionDeadlineLabel(current)}
  {@const copy = CONVERSION_COPY[current.provider]}
  <section
    aria-labelledby={titleId}
    class={["@container/conversion rounded-xl border border-border/70 px-4 py-3.5 sm:px-5", className]}
    data-testid="connect-conversion-banner"
    data-phase={current.phase}
  >
    <div
      class="flex flex-col gap-3 @2xl/conversion:flex-row @2xl/conversion:items-center @2xl/conversion:justify-between @2xl/conversion:gap-6"
    >
      <div class="flex min-w-0 items-start gap-2.5">
        <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
          {#if urgent}
            <Hourglass class="size-4 text-amber-600 dark:text-amber-400" />
          {:else}
            <Signpost class="size-4 text-muted-foreground" />
          {/if}
        </span>
        <div class="min-w-0 space-y-0.5">
          <h2 id={titleId} class="text-pretty text-sm font-medium leading-5">
            {copy.title({ channel: current.channel })}
          </h2>
          <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
            <span class={urgent ? "font-medium text-foreground" : undefined}>
              {m.connect_conversion_transition_deadline({ deadline })}
            </span>
            {copy.fallback()}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap gap-2 pl-[1.625rem] @2xl/conversion:shrink-0 @2xl/conversion:pl-0">
        {#each CONVERSION_CHOICES as choice (choice)}
          <Button variant="outline" size="sm" onclick={() => (choosing = choice)}>
            {#if choice === "stay"}
              <ChatPeerGlyph provider={current.provider} />
            {:else}
              <ReintersectMark />
            {/if}
            {conversionChoiceLabel(choice, current.provider)}
          </Button>
        {/each}
      </div>
    </div>
  </section>

  <ConversionChoiceDialog
    open={choosing !== undefined}
    initialChoice={choosing ?? "reintersect"}
    transition={current}
    {deadline}
    onOpenChange={(open) => {
      if (!open) choosing = undefined;
    }}
  />
{/if}
