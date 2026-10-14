<script lang="ts">
  import type { Snippet } from "svelte";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { preloadRouteCode } from "$lib/prefetches/routeCode";
  import { useCircleSettingsPrefetch } from "$lib/prefetches/settings/useCircleSettingsPrefetch.svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  const BACK_CLASS =
    "mb-6 hidden h-8 max-w-full items-center gap-1.5 rounded-md text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:flex";

  interface Props {
    slug: string;
    title: string;
    description?: string;
    back?: { href: string; label: string };
    heading?: Snippet;
    actions?: Snippet;
    children: Snippet;
  }

  const { slug, title, description, back, heading, actions, children }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug }));
  const circle = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug ? circleQuery.current : undefined,
  );
  const circleConnection = useCircleConnection(() => circle?.id);
  const counterpart = $derived(circleConnection.identity?.counterpart);
  const overviewHref = $derived(`/settings/circle/${slug}`);
  const overviewIntent = usePrefetchIntent(() =>
    preloadRouteCode({ route: "/settings/circle/[slug]", href: overviewHref }),
  );

  useCircleSettingsPrefetch(() => ({
    slug: overviewIntent.active ? slug : undefined,
    tab: "overview",
    ttl: INTENT_PREFETCH_TTL,
  }));

  const returnToOverview = () => {
    void goto(`/settings/circle/${slug}`, { state: { ...page.state } });
  };
</script>

{#if circle}
  <div class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-4 sm:px-10 lg:pt-11">
    {#if back}
      <a
        href={back.href}
        onclick={(event) => navigateWithinSettings(event, back.href)}
        class={BACK_CLASS}
      >
        <ChevronLeft class="size-3.5 shrink-0" />
        <span class="truncate">{back.label}</span>
      </a>
    {:else}
      <button
        type="button"
        aria-label={m.settings_circle_page_back_to_overview()}
        onclick={returnToOverview}
        {@attach overviewIntent.attach}
        class={BACK_CLASS}
      >
        <ChevronLeft class="size-3.5 shrink-0" />
        {#if counterpart}
          <span class="shrink-0" aria-hidden="true">
            <ConnectPeerLogo
              id={counterpart.id}
              organizationId={counterpart.organizationId}
              name={counterpart.displayName}
              avatarUrl={counterpart.avatarUrl}
              class="size-4"
              fallbackClass="text-[7px]"
            />
          </span>
          <span class="min-w-0 truncate">{counterpart.displayName}</span>
          {#if counterpart.displayName !== circle.name}
            <span class="min-w-0 shrink-[999] truncate font-normal text-muted-foreground/70">
              {circle.name}
            </span>
          {/if}
        {:else}
          <span class="text-sm leading-none" aria-hidden="true">{circle.emoji}</span>
          <span class="truncate">{circle.name}</span>
        {/if}
      </button>
    {/if}

    <div class="@container/settings">
      <header
        class="mb-6 flex min-w-0 flex-col gap-4 @sm/settings:flex-row @sm/settings:items-center @sm/settings:justify-between"
      >
        <div class="min-w-0">
          {#if heading}
            {@render heading()}
          {:else}
            <h1 class="text-xl font-semibold tracking-[-0.02em]">{title}</h1>
            {#if description}
              <p class="mt-1.5 text-[13px] text-muted-foreground sm:text-[13.5px]">
                {description}
              </p>
            {/if}
          {/if}
        </div>
        {#if actions}
          <div class="shrink-0 self-start @sm/settings:self-auto">{@render actions()}</div>
        {/if}
      </header>
      {@render children()}
    </div>
  </div>
{/if}
