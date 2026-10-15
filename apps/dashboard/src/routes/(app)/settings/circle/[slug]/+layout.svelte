<script lang="ts">
  import type { LayoutProps } from "./$types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { CIRCLE_MEMBERS_PAGE_SIZE, getCircleMembersPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { CircleSettingsSkeleton } from "$lib/components/ui/settings/parts/circle";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCirclePermissions } from "$lib/hooks";
  import { hasCurrentRole } from "$lib/hooks/rolePermissions";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";

  const { data, children }: LayoutProps = $props();

  const circleQuery = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: data.slug }));
  const circlePermissions = useCirclePermissions(() => ({ slug: data.slug }));
  const memberQuery = circlePermissions.query;
  const sidebarCircles = useZeroQuery(() => queries.circles.myCircles());
  const circleChatFlag = useCircleChatFlag();
  const circle = $derived(
    !circleQuery.stale && circleQuery.current?.slug === data.slug ? circleQuery.current : undefined,
  );
  const member = $derived(
    circle !== undefined && !memberQuery.stale && memberQuery.current?.teamId === circle.id
      ? memberQuery.current
      : undefined,
  );
  const sidebarMembership = $derived(
    sidebarCircles.current.find(({ team }) => team?.slug === data.slug),
  );
  const skeletonCanManage = $derived(hasCurrentRole(sidebarMembership?.role, ["owner", "admin"]));
  const readableByEveryMember = $derived(
    page.route.id === "/(app)/settings/circle/[slug]" ||
      ["/members", "/memory", "/emoji", "/notifications", "/statuses"].some((suffix) =>
        page.route.id?.endsWith(suffix),
      ),
  );
  const canViewSettings = $derived(
    readableByEveryMember
      ? hasCurrentRole(member?.role, ["owner", "admin", "member"])
      : hasCurrentRole(member?.role, ["owner", "admin"]),
  );
  const settingsState = $derived.by(() => {
    if ((!circleQuery.stale && circleQuery.error) || (!memberQuery.stale && memberQuery.error)) {
      return "error";
    }
    if (!circleQuery.stale && circleQuery.notFound) return "not-found";

    if (circle && !memberQuery.stale && memberQuery.complete) {
      return canViewSettings ? "complete" : "unauthorized";
    }

    return "loading";
  });
  usePrefetch(() => ({
    queries:
      settingsState === "complete"
        ? getCircleMembersPageQuery({
            circleSlug: data.slug,
            excludeSelf: true,
            dir: "backward",
            limit: CIRCLE_MEMBERS_PAGE_SIZE,
            start: null,
          })
        : undefined,
    ttl: "5m",
  }));
  useAppStartupReady(() => settingsState !== "loading", "settings.circle");
  const skeletonVariant = $derived.by(() => {
    const routeId = page.route.id;

    if (routeId?.endsWith("/general")) return "general";
    if (routeId?.endsWith("/access")) return "access";
    if (routeId?.endsWith("/members")) return "members";
    if (routeId?.endsWith("/memory")) return "memory";
    if (routeId?.endsWith("/emoji")) return "emoji";
    if (routeId?.endsWith("/notifications")) return "notifications";
    if (routeId?.endsWith("/statuses")) return "statuses";
    if (routeId?.endsWith("/webhooks")) return "webhooks";

    return "overview";
  });
  const redirectDestination = $derived.by(() => {
    if (settingsState === "not-found") return resolve("/settings");
    if (settingsState === "unauthorized") return `/circles/${data.slug}`;

    return undefined;
  });

  $effect(() => {
    if (!redirectDestination) return;

    void goto(redirectDestination, {
      replaceState: true,
      state: { ...page.state },
    });
  });
</script>

{#if settingsState === "complete"}
  {@render children()}
{:else if settingsState === "error"}
  <section
    class="mx-auto flex min-h-80 w-full max-w-[704px] flex-col items-center justify-center gap-3 px-4 text-center sm:px-10"
    aria-labelledby="circle-settings-error-title"
  >
    <CircleAlert class="size-7 text-destructive" />
    <div class="space-y-1">
      <h1 id="circle-settings-error-title" class="text-base font-semibold">
        {m.settings_circle_layout_load_failed_title()}
      </h1>
      <p class="text-sm text-muted-foreground">
        {m.settings_circle_layout_load_failed_description()}
      </p>
    </div>
  </section>
{:else if settingsState === "not-found"}
  <p class="mx-auto flex min-h-80 items-center px-4 text-sm text-muted-foreground" role="status">
    {m.settings_circle_layout_not_found()}
  </p>
{:else if settingsState === "unauthorized"}
  <p class="mx-auto flex min-h-80 items-center px-4 text-sm text-muted-foreground" role="status">
    {m.settings_circle_layout_unauthorized()}
  </p>
{:else}
  <CircleSettingsSkeleton
    variant={skeletonVariant}
    canManage={skeletonCanManage}
    chatEnabled={circleChatFlag.flagValue === true}
    circle={sidebarMembership?.team}
  />
{/if}
