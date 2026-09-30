<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { personPath } from "@reintersect/effect/schema";
  import {
    MentionCardSkeleton,
    MentionErrorCard,
    MentionUnavailableCard,
    PersonMentionCard,
  } from "@reintersect/tiptap-svelte";
  import { cn, Drawer, HoverCard, mergeProps, Skeleton, useIsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { uniqueMemoryTexts } from "@reintersect/zero/helpers";
  import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
  import { onDestroy } from "svelte";
  import { analytics } from "$lib/analytics";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    memberId: string;
    name?: string;
    user: { firstName?: string | null; lastName?: string | null; image?: string | null } | null;
    class?: string;
  }

  const { memberId, name, user, class: className }: Props = $props();

  const z = useZero();
  const isPhone = useIsPhone();
  const personQuery = useZeroQuery(() => queries.people.person({ memberId }));
  const person = $derived(personQuery.current);
  const detailsLabel = $derived(
    name ? m.circles_reference_details({ name }) : m.common_status_loading(),
  );
  let open = $state(false);
  let detailsActive = $state(false);
  let closeTimer: number | undefined;
  const sharedCirclesQuery = useZeroQuery(
    () => (detailsActive && person ? queries.people.sharedCircles({ memberId }) : undefined),
    { ttl: "30s" },
  );
  const sharedCircles = $derived(
    (sharedCirclesQuery.current ?? []).map((team) => ({
      emoji: team.emoji,
      name: team.name,
      slug: team.slug,
    })),
  );
  const memoryExtras = useMemoryExtrasFeature();
  const agentNoun = useAgentNoun();
  const memoryFactsQuery = useZeroQuery(
    () =>
      detailsActive && person && memoryExtras.current
        ? queries.memories.entityFacts({ kind: "member", id: memberId })
        : undefined,
    { ttl: "30s" },
  );
  const memoryFacts = $derived(uniqueMemoryTexts(memoryFactsQuery.current ?? []));
  const isSelf = $derived(memberId === z.context?.memberId);
  const href = $derived(person ? personPath({ personId: memberId }) : undefined);

  const reportMemoryFacts = (factCount: number) =>
    analytics.capture("mention_memory_facts_shown", {
      entity_kind: "member",
      fact_count: factCount,
    });

  const setOpen = (nextOpen: boolean) => {
    open = nextOpen;
    detailsActive = nextOpen;
  };

  const beginDetails = () => {
    if (closeTimer !== undefined) window.clearTimeout(closeTimer);
    closeTimer = undefined;
    detailsActive = true;
  };

  const focusDetails = () => {
    if (closeTimer !== undefined) window.clearTimeout(closeTimer);
    closeTimer = undefined;
    setOpen(true);
  };

  const scheduleDetailsClose = () => {
    if (closeTimer !== undefined) window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => {
      if (!open) detailsActive = false;
      closeTimer = undefined;
    }, 120);
  };

  onDestroy(() => {
    if (closeTimer !== undefined) window.clearTimeout(closeTimer);
  });
</script>

{#if isPhone.current}
  <Drawer.Root bind:open={() => open, setOpen} fixed repositionInputs={false}>
    <Drawer.Trigger>
      {#snippet child(_trigger)}
        {@render referenceTrigger(_trigger.props, true)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[85dvh] overflow-clip">
      <Drawer.Title class="sr-only">{detailsLabel}</Drawer.Title>
      <div class="min-h-0 overflow-y-auto pb-6 pt-2">{@render details()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <HoverCard.Root bind:open={() => open, setOpen} openDelay={700} closeDelay={120}>
    <HoverCard.Trigger>
      {#snippet child(_trigger)}
        {@render referenceTrigger(_trigger.props, false)}
      {/snippet}
    </HoverCard.Trigger>

    <HoverCard.Content
      class="w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      align="start"
      sideOffset={6}
      role="dialog"
      aria-label={detailsLabel}
      onpointerenter={beginDetails}
      onfocusin={focusDetails}
      onfocusout={scheduleDetailsClose}
    >
      {@render details()}
    </HoverCard.Content>
  </HoverCard.Root>
{/if}

{#snippet referenceTrigger(rawTriggerProps: Record<string, unknown>, mobile: boolean)}
  {@const {
    role: _role,
    "aria-haspopup": _ariaHaspopup,
    "aria-expanded": _ariaExpanded,
    ...triggerProps
  } = rawTriggerProps}
  {@const mergedTriggerProps = mergeProps(triggerProps, {
    onpointerenter: mobile ? undefined : beginDetails,
    onpointerleave: mobile ? undefined : scheduleDetailsClose,
    onfocus: focusDetails,
    onblur: scheduleDetailsClose,
  })}
  {@const triggerClass = cn(
    "group/person inline-flex items-center whitespace-nowrap border-0 bg-transparent p-0 text-inherit no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
    className,
  )}
  {#if mobile}
    <button
      {...mergedTriggerProps}
      type="button"
      class={triggerClass}
      aria-label={detailsLabel}
      aria-haspopup="dialog"
      aria-expanded={open}
    >
      {@render referenceLabel()}
    </button>
  {:else}
    <a
      {...mergedTriggerProps}
      {href}
      class={triggerClass}
      aria-label={name ?? m.common_status_loading()}
    >
      {@render referenceLabel()}
    </a>
  {/if}
{/snippet}

{#snippet referenceLabel()}
  <!-- biome-ignore format: the avatar and name must stay adjacent with no whitespace text node between them -->
  <RowAvatar sizes="16px" {memberId} {user} class="mr-1.5 inline-block size-4 align-[-3px]" /><span
    class="transition-colors duration-150 group-hover/person:text-foreground"
    >{#if name}
      {name}
    {:else}
      <Skeleton tag="span" class="inline-block h-[1em] w-24 align-middle" aria-hidden="true" />
    {/if}</span
  >
{/snippet}

{#snippet details()}
  {#if personQuery.error}
    <MentionErrorCard />
  {:else if person?.user}
    <PersonMentionCard
      id={memberId}
      name={userDisplayName(person.user, "")}
      role={person.role}
      subtitle={person.subtitle}
      timeZone={memoryExtras.current ? person.timeZone : null}
      imageUrl={wrapApollo(person.user?.image)}
      imageSrcset={buildAvatarSrcset({
        image: person.user?.image,
        imageTransformedAt: person.user?.imageTransformedAt,
      })}
      {isSelf}
      {sharedCircles}
      sharedCirclesLoading={!(sharedCirclesQuery.complete || sharedCirclesQuery.error)}
      sharedCirclesError={sharedCirclesQuery.error !== undefined}
      {href}
      {memoryFacts}
      memoryFactsLoading={memoryExtras.current && !memoryFactsQuery.complete && !memoryFactsQuery.error}
      memoryFactsError={memoryFactsQuery.error !== undefined}
      memoryFactsNoun={memoryExtras.current ? agentNoun.lowerPlural : undefined}
      memoryFactsShown={reportMemoryFacts}
    />
  {:else if personQuery.notFound}
    <MentionUnavailableCard label={m.circles_reference_person_unavailable()} />
  {:else}
    <MentionCardSkeleton />
  {/if}
{/snippet}
