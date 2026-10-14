<script lang="ts">
  import type { HomeLine } from "./homeLines";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { homeBriefSourceRowsOf, queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import HomeSourceRow from "./HomeSourceRow.svelte";
  import { homeSourceViewOf } from "./homeSources";

  interface Props {
    line: Pick<HomeLine, "id" | "subjectKind" | "messageIds" | "circle">;
  }

  const { line }: Props = $props();

  const zero = useZero();

  const fromAgentChat = $derived(line.subjectKind === "agentChat");
  const messageIds = $derived([...line.messageIds]);

  const messages = useZeroQuery(() =>
    fromAgentChat ? undefined : queries.home.briefMessages({ messageIds }),
  );
  const agentMessages = useZeroQuery(() =>
    fromAgentChat ? queries.home.briefAgentMessages({ messageIds }) : undefined,
  );

  const active = $derived(fromAgentChat ? agentMessages : messages);
  const sourceContext = $derived({
    viewerId: zero.context?.memberId ?? "",
    circle: line.circle,
  });
  const sources = $derived(
    homeBriefSourceRowsOf({
      messages: messages.current ?? [],
      agentMessages: agentMessages.current ?? [],
    }).map((row) => homeSourceViewOf(row, sourceContext)),
  );
  const failed = $derived(active.error !== undefined);
  const loading = $derived(sources.length === 0 && !active.complete && !failed);
</script>

<div
  class="mt-1 rounded-lg border border-border/60 bg-muted/20 px-2.5 py-1"
  data-home-sources={line.id}
>
  {#if failed}
    <div
      class="flex items-center gap-2 py-1 text-[13px] leading-5 text-muted-foreground"
      role="alert"
    >
      <p class="min-w-0 flex-1">{m.home_brief_sources_failed()}</p>
      <Button
        variant="ghost"
        size="sm"
        class="h-7 px-2 text-[13px]"
        onclick={() => active.refetch()}
      >
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if loading}
    <div class="flex flex-col gap-2 py-2" aria-hidden="true">
      <Skeleton class="h-3.5 w-4/5" />
      <Skeleton class="h-3.5 w-3/5" />
    </div>
  {:else if sources.length === 0}
    <p class="py-1.5 text-[13px] leading-5 text-muted-foreground">
      {m.home_brief_sources_empty()}
    </p>
  {:else}
    <ol class="flex flex-col">
      {#each sources as source (source.id)}
        <HomeSourceRow {source} />
      {/each}
    </ol>
  {/if}
</div>
