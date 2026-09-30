<script lang="ts">
  import type { CallDoIt } from "$lib/components/calls/types";
  import Bot from "@lucide/svelte/icons/bot";
  import { m } from "@reintersect/copy/messages";
  import { Match } from "effect";
  import { resolve } from "$app/paths";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    doIt: CallDoIt;
  }

  const { doIt }: Props = $props();

  const agentNoun = useAgentNoun();

  const text = $derived.by(() => {
    const names = { name: doIt.name, noun: agentNoun.lower };

    const { summary, task } = doIt;

    return Match.value(doIt.state).pipe(
      Match.when("running", () => m.calls_panel_system_on_it({ ...names, task })),
      Match.when("done", () =>
        summary === null
          ? m.calls_panel_do_it_done(names)
          : m.calls_panel_system_result({ ...names, summary }),
      ),
      Match.when("failed", () => m.calls_panel_system_failed(names)),
      Match.exhaustive,
    );
  });
</script>

<div class="flex gap-2.5 px-3 pt-3 text-[13px] leading-snug text-muted-foreground" role="status">
  <div class="flex h-[1lh] w-7 shrink-0 items-center justify-center">
    {#if doIt.state === "running"}
      <CallSpinner class="size-4 [&_svg]:!size-4" />
    {:else}
      <Bot class="size-4" aria-hidden="true" />
    {/if}
  </div>
  <p class="min-w-0 flex-1 [text-wrap:pretty]">
    <span class="line-clamp-4">{text}</span>
    {#if doIt.state !== "running"}
      <a
        href={resolve(`/agents/${doIt.conversationId}`)}
        class="mt-0.5 inline-block rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {m.calls_panel_system_open_run()}
      </a>
    {/if}
  </p>
</div>
