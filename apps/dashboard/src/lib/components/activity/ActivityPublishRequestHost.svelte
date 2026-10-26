<script lang="ts">
  import type { ActivityPublishOutcome, ActivityPublishView } from "./activityPublishRequest";
  import type { ActivityEntry, HeaderSlots } from "./types";
  import PackageCheck from "@lucide/svelte/icons/package-check";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { watch } from "runed";
  import { toast } from "svelte-sonner";
  import AppAccessGroups from "$lib/components/apps/AppAccessGroups.svelte";
  import { isAppAccessEmpty } from "$lib/components/apps/appAccess";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { eq } from "$lib/effect";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivitySource from "./ActivitySource.svelte";
  import {
    approvePublishRequest,
    declinePublishRequest,
    loadPublishRequest,
    opensInPlace,
    publishRequestQueryKey,
  } from "./activityPublishRequest";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
  }

  const { entry, slots }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();

  const queryKey = $derived(publishRequestQueryKey(auth.orgId, entry.subjectId));
  const requestQuery = createQuery(() =>
    eq.queryOptions({
      queryKey,
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: () => loadPublishRequest(entry.subjectId),
    }),
  );

  const settle = (outcome: ActivityPublishOutcome) => {
    if (outcome._tag === "decided") {
      queryClient.setQueryData(queryKey, {
        _tag: "ready",
        request: outcome.request,
      } satisfies ActivityPublishView);
      return;
    }
    if (outcome._tag === "review") toast.error(m.activity_publish_needs_review());

    void requestQuery.refetch();
  };

  const approve = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["activityPublishApprove", entry.subjectId],
      mutationFn: () => approvePublishRequest(entry.subjectId),
      onSuccess: settle,
      onError: (error) => {
        captureException(error);
        toast.error(m.apps_install_publish_failed({ app: request?.app.name ?? "" }));
      },
    }),
  );

  const decline = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["activityPublishDecline", entry.subjectId],
      mutationFn: () => declinePublishRequest(entry.subjectId),
      onSuccess: settle,
      onError: (error) => {
        captureException(error);
        toast.error(m.apps_install_publish_decline_failed());
      },
    }),
  );

  const request = $derived(
    requestQuery.data?._tag === "ready" ? requestQuery.data.request : undefined,
  );
  const reviewHref = $derived(`/apps/install?publish=${encodeURIComponent(entry.subjectId)}`);
  const inPlace = $derived(request !== undefined && opensInPlace(request));
  const pending = $derived(approve.isPending || decline.isPending);
  const status = $derived.by(() => {
    if (request) return "ready";
    if (requestQuery.isError) return "failed";

    return requestQuery.data?._tag === "missing" ? "missing" : "loading";
  });
  const handled = $derived.by(() => {
    if (!request) return null;
    if (request.status === "approved")
      return m.apps_install_publish_approved_title({ app: request.app.name });
    if (request.status === "declined")
      return m.apps_install_publish_declined_title({ app: request.app.name });
    if (request.status === "superseded") return m.apps_install_publish_superseded_title();

    return request.canDecide ? null : m.activity_publish_waiting();
  });
  const context = $derived.by(() => {
    if (!request || handled !== null) return null;

    return inPlace
      ? m.activity_publish_context({ version: request.version.number })
      : m.activity_publish_review_context();
  });

  watch(
    () => entry.needsYou,
    () => void requestQuery.refetch(),
    { lazy: true },
  );
</script>

<ActivityCtaHost
  kind="appPublishRequest"
  title={request?.app.name ?? entry.title ?? untitledLabel(entry.subjectKind)}
  {slots}
  {status}
  missing={m.activity_publish_missing()}
  {context}
  {handled}
  onretry={() => void requestQuery.refetch()}
>
  {#snippet facts()}
    {#if request}
      <ActivityCtaFact>
        {#snippet lead()}
          <PackageCheck class="size-3.5" aria-hidden="true" />
        {/snippet}
        {m.activity_publish_version({ app: request.app.name, version: request.version.number })}
      </ActivityCtaFact>
      <ActivityCtaFact>
        {m.activity_publish_asked_by({ name: request.requester.name })}
      </ActivityCtaFact>
    {/if}
  {/snippet}

  {#snippet source()}
    {#if request}
      {@const firstPublish = request.published === null}
      {@const shown = firstPublish ? request.access : request.added}
      <ActivitySource state="ready" href={reviewHref} hrefLabel={m.activity_publish_review()}>
        {#if request.app.description}
          <p class="line-clamp-3 text-pretty text-[13px] leading-5 text-foreground/85">
            {request.app.description}
          </p>
        {/if}
        <h4 class="text-[13px] font-medium leading-5 text-foreground">
          {firstPublish
            ? m.apps_install_publish_first_heading({ app: request.app.name })
            : m.apps_install_publish_added_heading({ version: request.version.number })}
        </h4>
        {#if isAppAccessEmpty(shown)}
          <p class="text-[13px] leading-5 text-muted-foreground">
            {m.apps_install_publish_added_none()}
          </p>
        {:else}
          <AppAccessGroups
            appName={request.app.name}
            access={shown}
            variant="section"
            blockCatalog={request.access.blocks}
          />
        {/if}
      </ActivitySource>
    {/if}
  {/snippet}

  {#snippet actions()}
    {#if inPlace}
      <Button
        size="sm"
        class="h-8 px-3 text-[13px]"
        disabled={pending}
        onclick={() => approve.mutate(undefined)}
      >
        {approve.isPending ? m.apps_install_publish_approving() : m.apps_install_publish_approve()}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class="h-8 px-3 text-[13px]"
        disabled={pending}
        onclick={() => decline.mutate(undefined)}
      >
        {decline.isPending ? m.apps_install_publish_declining() : m.apps_install_publish_decline()}
      </Button>
    {:else}
      <Button size="sm" class="h-8 px-3 text-[13px]" href={reviewHref}>
        {m.activity_publish_review()}
      </Button>
    {/if}
  {/snippet}
</ActivityCtaHost>
