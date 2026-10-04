<script lang="ts">
  import type { JoinInvite } from "@reintersect/connect-svelte/join";
  import type { PageProps } from "./$types";
  import JoinActions from "@reintersect/connect-svelte/components/JoinActions";
  import JoinInvalid from "@reintersect/connect-svelte/components/JoinInvalid";
  import JoinPage from "@reintersect/connect-svelte/components/JoinPage";
  import {
    beginJoinSlackInstall,
    JOIN_SLACK_OUTCOME_COPY,
    joinInvalidCopy,
    joinInviteQuery,
    joinRequestFailure,
    joinRequestFailureLine,
  } from "@reintersect/connect-svelte/join";
  import { m } from "@reintersect/copy/messages";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Match, Option } from "effect";
  import { MetaTags } from "svelte-meta-tags";
  import { page } from "$app/state";
  import { joinReintersectUrl } from "$lib/connectJoin/links";
  import { joinPageMeta } from "$lib/connectJoin/meta";
  import { dashboardOrigin, shareOriginFor } from "$lib/serviceOrigins";

  const { data }: PageProps = $props();

  const endpoint = $derived({ backendUrl: data.backendUrl, fetch, token: data.token });
  const inviteQuery = createQuery(() => joinInviteQuery(endpoint));

  const beginSlack = createMutation(() => ({
    mutationKey: ["connect-join", "beginSlackInstall"],
    mutationFn: () => beginJoinSlackInstall(endpoint),
    onSuccess: ({ authorizeUrl }) => window.location.assign(authorizeUrl),
    onError: (error) => {
      const inviteClosed = Option.exists(
        joinRequestFailure(error),
        ({ _tag }) => _tag === "ConnectInviteInvalidError",
      );

      if (inviteClosed) void inviteQuery.refetch();
    },
  }));

  const state = $derived(inviteQuery.data);
  const invite = $derived(state?._tag === "Open" ? state.invite : undefined);
  const invalidCopy = $derived(
    Match.value(state).pipe(
      Match.when({ _tag: "Closed" }, (closed) => joinInvalidCopy(closed)),
      Match.when({ _tag: "Unknown" }, () => joinInvalidCopy({ reason: "unknown" })),
      Match.orElse(() => undefined),
    ),
  );
  const loadFailed = $derived(
    (state?._tag === "Unavailable" || inviteQuery.isError) && !inviteQuery.isFetching,
  );

  const notice = $derived.by(() => {
    if (beginSlack.isError) {
      return joinRequestFailureLine({
        error: beginSlack.error,
        fallback: m.connect_join_begin_failed,
        alreadyConnected: m.connect_join_slack_already_connected,
      });
    }

    return data.slackOutcome === null ? undefined : JOIN_SLACK_OUTCOME_COPY[data.slackOutcome]();
  });

  const reintersectHref = $derived(
    joinReintersectUrl({ dashboardOrigin: dashboardOrigin(), token: data.token }),
  );
  const meta = $derived(
    joinPageMeta({ state, token: data.token, shareOrigin: shareOriginFor(page.url) }),
  );
</script>

<MetaTags {...meta} />

{#snippet actions(loaded: JoinInvite)}
  <JoinActions
    paths={loaded.paths}
    {reintersectHref}
    slackPending={beginSlack.isPending || beginSlack.isSuccess}
    onaddtoslack={() => beginSlack.mutate()}
  />
{/snippet}

{#if invalidCopy}
  <JoinInvalid {...invalidCopy} />
{:else}
  <JoinPage {invite} {loadFailed} {notice} {actions} onretry={() => void inviteQuery.refetch()} />
{/if}
