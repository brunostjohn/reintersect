import type { JoinInvalidCopy } from "@reintersect/connect-svelte/join";
import type { ConnectChatProvider } from "@reintersect/effect/schema";
import {
  JOIN_DISCORD_TIMED_OUT_COPY,
  JOIN_SLACK_TIMED_OUT_COPY,
  joinInvalidCopy,
  resolveInviterAvatar,
} from "@reintersect/connect-svelte/join";
import { m } from "@reintersect/copy/messages";
import { connectJoinUrl } from "@reintersect/effect/schema/permalinkUrls";
import { createQuery } from "@tanstack/svelte-query";
import { Array, Effect } from "effect";
import { analytics } from "$lib/analytics";
import { API_URL, SHARE_URL } from "$lib/constants";
import { APIClient, eq } from "$lib/effect";
import { useTitle } from "$lib/hooks";
import { isDiscordSessionExpired, isSlackSessionExpired, joinFailureLine } from "./joinErrors";

interface JoinPickerProvider {
  readonly alreadyConnected: () => string;
  readonly timedOut: JoinInvalidCopy;
  readonly pageTitle: () => string;
  readonly isSessionExpired: (error: unknown) => boolean;
}

const JOIN_PICKER_PROVIDERS: Record<ConnectChatProvider, JoinPickerProvider> = {
  slack: {
    alreadyConnected: m.connect_join_slack_already_connected,
    timedOut: JOIN_SLACK_TIMED_OUT_COPY,
    pageTitle: m.connect_join_picker_page_title,
    isSessionExpired: isSlackSessionExpired,
  },
  discord: {
    alreadyConnected: m.connect_discord_join_already_connected,
    timedOut: JOIN_DISCORD_TIMED_OUT_COPY,
    pageTitle: m.connect_discord_picker_page_title,
    isSessionExpired: isDiscordSessionExpired,
  },
};

interface JoinPickerOptions {
  readonly provider: ConnectChatProvider;
  readonly token: () => string;
  readonly nonce: () => string | undefined;
  readonly sessionFailures: () => ReadonlyArray<unknown>;
  readonly theirWorkspace: () => string | undefined;
}

export const useJoinPicker = ({
  provider,
  token,
  nonce,
  sessionFailures,
  theirWorkspace,
}: JoinPickerOptions) => {
  const { alreadyConnected, timedOut, pageTitle, isSessionExpired } =
    JOIN_PICKER_PROVIDERS[provider];
  const reportedOpens = new Set<string>();

  const inviteQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["connectInvite", token()],
      retry: false,
      refetchOnWindowFocus: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        const invite = yield* client.ConnectInvite.getConnectInvite({ path: { token: token() } });

        return resolveInviterAvatar(invite, API_URL);
      }),
    }),
  );

  const inviteHref = $derived(connectJoinUrl({ shareUrl: SHARE_URL, token: token() }));
  const sessionExpired = $derived(
    nonce() === undefined || Array.some(sessionFailures(), isSessionExpired),
  );
  const closedCopy = $derived(
    inviteQuery.data?._tag === "closed"
      ? joinInvalidCopy({ reason: inviteQuery.data.reason, parties: inviteQuery.data })
      : undefined,
  );
  const context = $derived.by(() => {
    const invite = inviteQuery.data;
    const workspace = theirWorkspace();

    if (invite?._tag !== "open" || workspace === undefined) return undefined;

    return m.connect_join_picker_context({
      theirWorkspace: workspace,
      circle: invite.circleName,
      workspace: invite.hostWorkspaceName,
    });
  });

  $effect(() => {
    const invite = inviteQuery.data;
    const connectionId = invite?._tag === "open" ? invite.connectionId : undefined;

    if (!connectionId || reportedOpens.has(connectionId)) return;

    reportedOpens.add(connectionId);
    analytics.capture("connect_join_opened", {
      target_connection_id: connectionId,
      path: "picker",
      provider,
    });
  });

  useTitle((titleStore) => {
    titleStore.title = pageTitle();
  });

  return {
    timedOut,
    get inviteHref() {
      return inviteHref;
    },
    get sessionExpired() {
      return sessionExpired;
    },
    get closedCopy() {
      return closedCopy;
    },
    get context() {
      return context;
    },
    failureLine: (error: unknown, fallback: () => string) =>
      joinFailureLine({ error, fallback, alreadyConnected }),
  };
};
