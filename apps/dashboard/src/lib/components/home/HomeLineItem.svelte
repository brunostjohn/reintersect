<script lang="ts">
  import type { HomeLine } from "./homeLines";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn } from "@reintersect/ui";
  import { untrack } from "svelte";
  import ActivitySubjectGlyph from "$lib/components/activity/ActivitySubjectGlyph.svelte";
  import CircleHoverCard from "$lib/components/circleAbout/CircleHoverCard.svelte";
  import { FaceStack } from "$lib/components/circleChat/primitives";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useZero } from "$lib/components/zero";
  import HomeTargetPrefetch from "$lib/prefetches/HomeTargetPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import HomeLineSources from "./HomeLineSources.svelte";
  import { homeLineFaces } from "./homeLines";

  interface Props {
    line: HomeLine;
  }

  const { line }: Props = $props();

  const zero = useZero();
  const intent = usePrefetchIntent();

  const GLYPH = "flex h-6 w-4 items-center justify-center";
  const LINK =
    "rounded-sm underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const expandable = $derived(line.messageCount > 0 && line.messageIds.length > 0);

  let open = $state(untrack(() => !line.sure && expandable));
  let opened = $state(untrack(() => open));
  let toggled = $state(false);

  const glyphEntry = $derived({
    subjectKind: line.subjectKind,
    phase: line.phase,
    agentKind: line.agentKind,
  });
  const people = $derived([...homeLineFaces(line, zero.context?.memberId)]);
  const hasMeta = $derived(people.length > 0 || expandable || line.circle !== null);

  const toggle = (next: boolean) => {
    toggled = true;
    opened = opened || next;
    open = next;
  };
</script>

{#snippet text()}
  {#if line.href}
    <a href={line.href} class={LINK} {@attach intent.attach}>{line.text}</a>
  {:else}
    {line.text}
  {/if}
{/snippet}

{#snippet faces()}
  <span class="flex shrink-0 items-center" data-meta-item="" data-line-faces="">
    <FaceStack faces={people} key={(memberId) => memberId}>
      {#snippet face(memberId)}
        <AvatarWrapper {memberId} sizes="16px" class="size-full" />
      {/snippet}
    </FaceStack>
  </span>
{/snippet}

{#if intent.active && line.target}
  <HomeTargetPrefetch target={line.target} />
{/if}

<Collapsible.Root {open} onOpenChange={toggle}>
  <article
    class="grid grid-cols-[16px_minmax(0,1fr)] gap-x-3 py-2.5"
    data-home-line={line.id}
    data-line=""
  >
    <span class={GLYPH} aria-hidden="true" data-line-glyph="">
      {#if line.sure}
        <ActivitySubjectGlyph entry={glyphEntry} />
      {:else}
        <CircleHelp class="size-3.5 text-muted-foreground" />
      {/if}
    </span>
    <div class="flex min-w-0 flex-col">
      <p class="text-pretty text-sm leading-6 text-foreground/80" data-line-text="">
        {@render text()}
      </p>

      {#if !line.sure}
        <p class="mt-0.5 text-[13px] leading-5 text-muted-foreground">{m.home_brief_unsure()}</p>
      {/if}

      {#if hasMeta}
        <div
          class="flex h-6 min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
          data-line-meta=""
        >
          {#if expandable}
            <Collapsible.Trigger
              class="group/sources -ms-1 flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {#if people.length > 0}
                {@render faces()}
              {/if}
              <span class="tabular-nums" data-meta-item="">
                {m.home_brief_messages({ count: line.messageCount })}
              </span>
              <span class="flex shrink-0 items-center" data-meta-item="">
                <ChevronDown
                  class="size-3 transition-transform duration-200 group-data-[state=open]/sources:rotate-180 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </span>
            </Collapsible.Trigger>
          {:else if people.length > 0}
            {@render faces()}
          {/if}
          {#if line.circle}
            {#if expandable || people.length > 0}
              <span class="shrink-0" aria-hidden="true" data-meta-item="">·</span>
            {/if}
            <CircleHoverCard
              slug={line.circle.slug}
              teamId={line.circle.id}
              class="group/circle flex min-w-0 items-center gap-1 transition-colors hover:text-foreground focus-visible:text-foreground"
              data-line-circle=""
            >
              <span class="shrink-0" aria-hidden="true" data-meta-item="">{line.circle.emoji}</span>
              <span
                class="min-w-0 truncate underline-offset-2 group-hover/circle:underline"
                data-meta-item=""
              >
                {line.circle.name}
              </span>
            </CircleHoverCard>
          {/if}
        </div>
      {/if}

      {#if expandable}
        <Collapsible.Content
          class={cn(
            "overflow-hidden",
            toggled &&
              "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none",
          )}
        >
          {#if opened}
            <HomeLineSources {line} />
          {/if}
        </Collapsible.Content>
      {/if}
    </div>
  </article>
</Collapsible.Root>
