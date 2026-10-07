<script lang="ts">
  import type { JoinInvite } from "@reintersect/connect-svelte/join";
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import type { PageProps } from "./$types";
  import JoinActions from "@reintersect/connect-svelte/components/JoinActions";
  import JoinInvalid from "@reintersect/connect-svelte/components/JoinInvalid";
  import JoinPage from "@reintersect/connect-svelte/components/JoinPage";
  import {
    beginJoinChatInstall,
    JOIN_DISCORD_OUTCOME_COPY,
    JOIN_SLACK_OUTCOME_COPY,
    joinBeginFailureLine,
    joinInvalidCopy,
    joinInviteQuery,
    joinRequestFailure,
  } from "@reintersect/connect-svelte/join";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Array, Match, Option } from "effect";
  import { MetaTags } from "svelte-meta-tags";
  import { page } from "$app/state";
  import { joinReintersectUrl } from "$lib/connectJoin/links";
  import { joinPageMeta } from "$lib/connectJoin/meta";
  import { dashboardOrigin, shareOriginFor } from "$lib/serviceOrigins";

  const { data }: PageProps = $props();

  const endpoint = $derived({ backendUrl: data.backendUrl, fetch, token: data.token });
  const inviteQuery = createQuery(() => joinInviteQuery(endpoint));

  const PATH_CLOSED_TAGS = ["ConnectInviteInvalidError", "ConnectDisabledError"];

  const refetchWhenPathClosed = (error: Error) => {
    const pathClosed = Option.exists(joinRequestFailure(error), ({ _tag }) =>
      Array.contains(PATH_CLOSED_TAGS, _tag),
    );

    if (pathClosed) void inviteQuery.refetch();
  };

  const beginInstall = createMutation(() => ({
    mutationKey: ["connect-join", "beginInstall"],
    mutationFn: (provider: ConnectChatProvider) => beginJoinChatInstall({ ...endpoint, provider }),
    onSuccess: ({ authorizeUrl }) => window.location.assign(authorizeUrl),
    onError: refetchWhenPathClosed,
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

  const leavingFor = $derived(
    beginInstall.isPending || beginInstall.isSuccess ? (beginInstall.variables ?? null) : null,
  );
  const notice = $derived.by(() => {
    if (beginInstall.isError && beginInstall.variables) {
      return joinBeginFailureLine({ provider: beginInstall.variables, error: beginInstall.error });
    }

    if (data.discordOutcome !== null) return JOIN_DISCORD_OUTCOME_COPY[data.discordOutcome]();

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
    pending={leavingFor}
    onadd={(provider) => beginInstall.mutate(provider)}
  />
{/snippet}

{#if invalidCopy}
  <JoinInvalid {...invalidCopy} />
{:else}
  <JoinPage {invite} {loadFailed} {notice} {actions} onretry={() => void inviteQuery.refetch()} />
{/if}
