<script lang="ts">
  import type { HomeSourceView } from "./homeSources";
  import { m } from "@reintersect/copy/messages";
  import { cn, Timestamp } from "@reintersect/ui";
  import { agentGlyph } from "$lib/components/activity/agentGlyph";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";
  import HomeTargetPrefetch from "$lib/prefetches/HomeTargetPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    source: HomeSourceView;
  }

  const { source }: Props = $props();

  const intent = usePrefetchIntent();

  const ROW =
    "-mx-1.5 grid grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-x-2.5 rounded-md px-1.5 py-1.5 text-[13px]";
</script>

{#snippet content()}
  <span class="flex h-5 items-center justify-center">
    {#if source.face.kind === "actor"}
      <ActorAvatar identity={source.face.identity} sizes="16px" class="size-4" />
    {:else}
      {@const AgentIcon = agentGlyph(source.face.agentKind)}
      <AgentIcon
        class={cn("size-3.5 shrink-0", source.failed ? "text-destructive" : "text-foreground/80")}
        aria-hidden="true"
        data-agent-glyph={source.face.agentKind ?? "reintersect"}
      />
    {/if}
  </span>

  <div class="min-w-0 leading-5">
    {#if source.failed && source.text === ""}
      <span class="text-foreground/75">{m.home_brief_source_failed({ agent: source.name })}</span>
    {:else}
      <span class="font-medium text-foreground">{source.name}</span>
      {#if source.machine}
        <MachineText wrap class="inline">{source.text}</MachineText>
      {:else}
        <span class="text-foreground/75">{source.text}</span>
      {/if}
    {/if}
  </div>

  <Timestamp
    size="xs"
    time={source.at}
    live={false}
    variant="timeOfDay"
    class="leading-5 tabular-nums text-muted-foreground"
  />
{/snippet}

{#if intent.active && source.target}
  <HomeTargetPrefetch target={source.target} />
{/if}

<li data-home-source={source.id}>
  {#if source.href}
    <a
      href={source.href}
      class={cn(
        ROW,
        "transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
      data-home-source-link=""
      {@attach intent.attach}
    >
      {@render content()}
    </a>
  {:else}
    <div class={ROW}>
      {@render content()}
    </div>
  {/if}
</li>
