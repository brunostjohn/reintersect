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
  import { ACTIVITY_CTA_PRIMARY, ACTIVITY_CTA_SECONDARY } from "./activityCta";
  import {
    approvePublishRequest,
    declinePublishRequest,
    loadPublishRequest,
    opensInPlace,
    publishAccessSummary,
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
  statement={request && handled === null
    ? m.activity_publish_statement({ app: request.app.name, version: request.version.number })
    : null}
  {context}
  {handled}
  handledTone={request?.status === "declined" ? "declined" : "done"}
  onretry={() => void requestQuery.refetch()}
>
  {#snippet facts()}
    {#if request}
      {@const firstPublish = request.published === null}
      {@const shown = firstPublish ? request.access : request.added}
      <ActivityCtaFact data-cta-access="">
        {#snippet lead()}
          <PackageCheck class="size-3.5" aria-hidden="true" />
        {/snippet}
        {#if isAppAccessEmpty(shown)}
          {m.activity_publish_nothing_new()}
        {:else if firstPublish}
          {m.activity_publish_asks({ parts: publishAccessSummary(shown) })}
        {:else}
          {m.activity_publish_adds({ parts: publishAccessSummary(shown) })}
        {/if}
      </ActivityCtaFact>
    {/if}
  {/snippet}

  {#snippet source()}
    {#if request}
      {@const firstPublish = request.published === null}
      {@const shown = firstPublish ? request.access : request.added}
      {#if !isAppAccessEmpty(shown)}
        <ActivitySource
          label={firstPublish
            ? m.activity_publish_asks_label()
            : m.activity_publish_new_label({ version: request.version.number })}
          state="ready"
        >
          <div data-cta-access-list="">
            <AppAccessGroups appName={request.app.name} access={shown} variant="section" />
          </div>
        </ActivitySource>
      {/if}
      {#if request.app.description}
        <ActivitySource label={m.activity_publish_about({ app: request.app.name })} state="ready">
          <p class="line-clamp-4 text-pretty text-sm leading-6 text-muted-foreground">
            {request.app.description}
          </p>
        </ActivitySource>
      {/if}
    {/if}
  {/snippet}

  {#snippet lead()}
    <PackageCheck />
  {/snippet}

  {#snippet actions()}
    {#if inPlace}
      <Button
        size="sm"
        class={ACTIVITY_CTA_PRIMARY}
        disabled={pending}
        onclick={() => approve.mutate(undefined)}
      >
        {approve.isPending ? m.apps_install_publish_approving() : m.apps_install_publish_approve()}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class={ACTIVITY_CTA_SECONDARY}
        disabled={pending}
        onclick={() => decline.mutate(undefined)}
      >
        {decline.isPending ? m.apps_install_publish_declining() : m.apps_install_publish_decline()}
      </Button>
    {:else}
      <Button size="sm" class={ACTIVITY_CTA_PRIMARY} href={reviewHref}>
        {m.activity_publish_review()}
      </Button>
    {/if}
  {/snippet}
</ActivityCtaHost>
