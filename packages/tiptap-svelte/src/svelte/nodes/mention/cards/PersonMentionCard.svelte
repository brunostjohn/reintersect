<script lang="ts">
  import type { MentionMemoryFact } from "#svelte/nodes/mention/types.ts";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import UsersRound from "@lucide/svelte/icons/users-round";
  import { m } from "@reintersect/copy/messages";
  import { circlePath } from "@reintersect/effect/schema/permalinkUrls";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import { cn } from "@reintersect/ui/utils";
  import { MediaQuery } from "svelte/reactivity";
  import { fly } from "svelte/transition";
  import LocalTime from "./LocalTime.svelte";
  import MentionMemoryFacts from "./MentionMemoryFacts.svelte";
  import { usePersonCardExtras } from "./personCardExtras";

  interface SharedCircle {
    emoji: string;
    name: string;
    slug: string;
  }

  interface Props {
    id: string;
    name: string;
    role?: string | null;
    subtitle?: string | null;
    timeZone?: string | null;
    imageUrl?: string;
    imageSrcset?: string;
    isSelf: boolean;
    sharedCircles?: readonly SharedCircle[];
    sharedCirclesLoading?: boolean;
    sharedCirclesError?: boolean;
    href?: string;
    memoryFacts?: readonly MentionMemoryFact[];
    memoryFactsLoading?: boolean;
    memoryFactsError?: boolean;
    memoryFactsNoun?: string;
    memoryFactsShown?: (factCount: number) => void;
  }

  const {
    id,
    name,
    role,
    subtitle,
    timeZone,
    imageUrl,
    imageSrcset,
    isSelf,
    sharedCircles = [],
    sharedCirclesLoading = false,
    sharedCirclesError = false,
    href,
    memoryFacts,
    memoryFactsLoading,
    memoryFactsError,
    memoryFactsNoun,
    memoryFactsShown,
  }: Props = $props();

  const isPhone = useIsPhone();
  const extras = usePersonCardExtras();
  const reducedMotion = new MediaQuery("(prefers-reduced-motion: reduce)");
  const pageTransitionDuration = $derived(reducedMotion.current ? 0 : 200);
  let mobilePage = $state<"person" | "circles">("person");
  let pageDirection = $state<1 | -1>(1);
  let desktopCirclesOpen = $state(false);
  const sharedCirclesId = $derived(`shared-circles-${id}`);

  const showCircles = () => {
    pageDirection = 1;
    mobilePage = "circles";
  };

  const showPerson = () => {
    pageDirection = -1;
    mobilePage = "person";
  };
</script>

{#snippet avatarBadge()}
  {#if extras}
    <extras.avatarBadge memberId={id} />
  {/if}
{/snippet}

{#snippet extraDetails(className: string)}
  {#if extras}
    <extras.details memberId={id} class={className} />
  {/if}
{/snippet}

{#snippet identity()}
  <FacehashAvatar
    {id}
    {name}
    {imageUrl}
    srcset={imageSrcset}
    sizes="36px"
    class="size-9 shrink-0"
    badge={extras ? avatarBadge : undefined}
    faceClass={extras?.avatarFaceClass}
  />
  <div class="min-w-0">
    <div class="flex min-w-0 items-center gap-1.5">
      <p class="min-w-0 truncate text-sm font-medium text-foreground">{name}</p>
      {#if role}
        <span
          class="shrink-0 rounded-[5px] border border-border px-[5px] text-[10px] font-medium capitalize leading-[15px] text-muted-foreground"
        >
          {role}
        </span>
      {/if}
    </div>
    {#if subtitle}
      <p class="mt-0.5 truncate text-xs text-muted-foreground/80">{subtitle}</p>
    {/if}
    {#if !isSelf}
      <LocalTime {timeZone} class="mt-0.5 text-xs text-muted-foreground/80" />
    {/if}
  </div>
{/snippet}

{#if isPhone.current}
  <div class="grid overflow-hidden px-3 pb-3">
    {#key mobilePage}
      <div
        class="col-start-1 row-start-1 min-w-0"
        in:fly={{ x: pageDirection * 8, duration: pageTransitionDuration }}
        out:fly={{ x: pageDirection * -8, duration: pageTransitionDuration }}
      >
        {#if mobilePage === "person"}
          <div class="flex items-center gap-2.5 px-1 py-3">
            {@render identity()}
          </div>

          {@render extraDetails("px-1 pb-2")}

          {#if !isSelf && (sharedCirclesLoading || sharedCirclesError)}
            {@render sharedCirclesStatus()}
          {:else if !isSelf && sharedCircles.length > 0}
            <button
              type="button"
              class="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
              onclick={showCircles}
            >
              <UsersRound class="size-4 shrink-0" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate">
                {m.mentions_person_card_shared_circles({ count: sharedCircles.length })}
              </span>
              <ChevronRight class="size-4 shrink-0" aria-hidden="true" />
            </button>
          {/if}

          {#if !isSelf && href}
            <a
              {href}
              class="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white no-underline transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
            >
              {m.mentions_person_card_message()}
              <MessageCircle class="size-4" aria-hidden="true" />
            </a>
          {/if}

          {@render memoryFactsBlock("-mx-3 mt-3 px-4 pt-3")}
        {:else}
          <div class="flex min-h-11 items-center gap-2 border-b border-border/70">
            <button
              type="button"
              class="-ml-1 flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
              onclick={showPerson}
            >
              <ArrowLeft class="size-4" aria-hidden="true" />
              {m.common_actions_back()}
            </button>
            <p class="min-w-0 flex-1 truncate pr-2 text-right text-sm text-muted-foreground">
              {m.mentions_person_card_circles_with({ name })}
            </p>
          </div>
          <div class="max-h-[50dvh] overflow-y-auto py-1">
            {@render sharedCircleList()}
          </div>
        {/if}
      </div>
    {/key}
  </div>
{:else}
  <div class="select-none p-1.5">
    {#if isSelf}
      <div class="flex items-center gap-2.5 px-2.5 py-2">
        {@render identity()}
      </div>
    {:else}
      <a
        {href}
        class="flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
      >
        {@render identity()}
      </a>
    {/if}

    {@render extraDetails("px-2.5 pb-1.5")}

    {#if !isSelf && (sharedCirclesLoading || sharedCirclesError)}
      {@render sharedCirclesStatus()}
    {:else if !isSelf && sharedCircles.length > 0}
      <div class="flex items-center px-2.5 pb-1.5 pt-1 text-xs text-muted-foreground/80">
        <div class="group/shared-circles relative min-w-0">
          <button
            type="button"
            class="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
            aria-expanded={desktopCirclesOpen}
            aria-controls={sharedCirclesId}
            onclick={() => (desktopCirclesOpen = !desktopCirclesOpen)}
          >
            <UsersRound class="size-[13px] shrink-0" aria-hidden="true" />
            <span class="truncate">
              {m.mentions_person_card_shared_circles({ count: sharedCircles.length })}
            </span>
          </button>
          <section
            id={sharedCirclesId}
            class={cn(
              "invisible absolute left-0 top-full z-50 mt-1 max-h-64 w-48 translate-y-1 overflow-y-auto rounded-md border bg-popover p-1.5 text-popover-foreground opacity-0 shadow-md transition duration-150 group-hover/shared-circles:visible group-hover/shared-circles:translate-y-0 group-hover/shared-circles:opacity-100 group-focus-within/shared-circles:visible group-focus-within/shared-circles:translate-y-0 group-focus-within/shared-circles:opacity-100 motion-reduce:transition-none",
              desktopCirclesOpen && "visible translate-y-0 opacity-100",
            )}
            aria-label={m.mentions_person_card_shared_circles_label()}
          >
            <div class="flex flex-col">
              {#each sharedCircles as circle (circle.slug)}
                <a
                  href={circlePath({ teamSlug: circle.slug })}
                  class="flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1.5 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                >
                  <span
                    class="flex size-3.5 shrink-0 select-none items-center justify-center text-[11px]"
                  >
                    {circle.emoji}
                  </span>
                  <span class="min-w-0 truncate text-xs">{circle.name}</span>
                </a>
              {/each}
            </div>
          </section>
        </div>
      </div>
    {/if}

    {@render memoryFactsBlock("-mx-1.5 mt-1 px-4 pb-1 pt-2")}
  </div>
{/if}

{#snippet memoryFactsBlock(className: string)}
  <MentionMemoryFacts
    noun={memoryFactsNoun}
    facts={memoryFacts}
    loading={memoryFactsLoading}
    error={memoryFactsError}
    onShown={memoryFactsShown}
    class={className}
  />
{/snippet}

{#snippet sharedCirclesStatus()}
  <div class="px-2.5 py-2 text-xs text-muted-foreground" aria-busy={sharedCirclesLoading}>
    {#if sharedCirclesLoading}
      <span class="sr-only">{m.common_status_loading()}</span>
      <Skeleton class="h-4 w-36" />
    {:else}
      <p role="alert">{m.editor_details_load_failed()}</p>
    {/if}
  </div>
{/snippet}

{#snippet sharedCircleList()}
  <div class="flex flex-col">
    {#each sharedCircles as circle (circle.slug)}
      <a
        href={circlePath({ teamSlug: circle.slug })}
        class="flex min-h-10 items-center gap-2 rounded-lg px-2 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
      >
        <span class="flex size-4 shrink-0 select-none items-center justify-center">
          {circle.emoji}
        </span>
        <p class="min-w-0 flex-1 truncate text-sm">{circle.name}</p>
        <span class="shrink-0 text-xs font-medium text-brand-500">{m.common_actions_open()}</span>
      </a>
    {/each}
  </div>
{/snippet}
