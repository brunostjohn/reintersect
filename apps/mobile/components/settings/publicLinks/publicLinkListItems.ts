import type { QueryResultDetails } from "@reintersect/database/zero";
import type { Href } from "expo-router";
import type {
  PublicLinkCreatorRow,
  PublicLinkListItem,
  PublicLinkRow,
  PublicLinksListState,
  PublicLinksListStatus,
  PublicLinkTeamRow,
  PublicRecapRow,
  WorkspacePublicRecap,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { getPublicLinkPermalink } from "@reintersect/effect/schema/permalinkUrls";
import { DateTime, Match, Option } from "effect";
import { publicRecapUrl } from "@/components/calls/callLinks";
import { SHARE_URL } from "@/lib/constants";

const circleOf = (team: PublicLinkTeamRow) => ({ name: team.name, emoji: team.emoji || null });

const recapTitle = (title: string | null | undefined) =>
  title?.trim() || m.calls_recap_call_title_fallback({ noun: "call" });

const sharerOf = (creator: PublicLinkCreatorRow | null | undefined) =>
  creator?.user ? { memberId: creator.id, name: userDisplayName(creator.user) } : null;

const linkSourceRoute = (link: PublicLinkRow): Option.Option<Href> =>
  Match.value(link.kind).pipe(
    Match.when("agentChat", () =>
      Option.map(
        Option.fromNullable(link.agentConversationId),
        (id) => ({ pathname: "/agent/[id]", params: { id } }) satisfies Href,
      ),
    ),
    Match.whenOr("post", "decision", "chatConversation", () =>
      Option.map(
        Option.all({
          postId: Option.fromNullable(link.postId),
          team: Option.fromNullable(link.team),
        }),
        ({ postId }) => ({ pathname: "/conversation/[id]", params: { id: postId } }) satisfies Href,
      ),
    ),
    Match.whenOr("passport", "chatMessage", "story", () => Option.none()),
    Match.exhaustive,
  );

export const publicLinkItem = (link: PublicLinkRow) =>
  ({
    id: link.id,
    kind: link.kind,
    title: link.title,
    url: getPublicLinkPermalink({ origin: SHARE_URL, kind: link.kind, token: link.token }),
    sourceRoute: Option.getOrNull(linkSourceRoute(link)),
    circle: link.team ? circleOf(link.team) : null,
    sharedAt: link.createdAt,
    snapshotAt: link.snapshotAt,
    sharer: sharerOf(link.createdBy),
  }) satisfies PublicLinkListItem;

export const publicRecapItem = (call: PublicRecapRow) =>
  Option.map(Option.fromNullable(call.recapShareToken), (token) => {
    const sharedAt = call.recapSharedAt ?? call.createdAt;

    return {
      id: call.id,
      kind: "callRecap",
      title: recapTitle(call.title),
      url: publicRecapUrl(token),
      sourceRoute: call.team
        ? { pathname: "/call/[callId]/summary", params: { callId: call.id } }
        : null,
      circle: call.team ? circleOf(call.team) : null,
      sharedAt,
      snapshotAt: sharedAt,
      sharer: null,
    } satisfies PublicLinkListItem;
  });

export const workspaceRecapItem = (recap: WorkspacePublicRecap) => {
  const sharedAt = DateTime.toEpochMillis(recap.sharedAt);

  return {
    id: recap.callId,
    kind: "callRecap",
    title: recapTitle(recap.title),
    url: publicRecapUrl(recap.token),
    sourceRoute: null,
    circle: recap.circle,
    sharedAt,
    snapshotAt: sharedAt,
    sharer: recap.sharedBy,
  } satisfies PublicLinkListItem;
};

interface PublicLinksListStatusOptions {
  readonly failed: boolean;
  readonly settled: boolean;
  readonly count: number;
}

export const publicLinksListStatus = ({
  failed,
  settled,
  count,
}: PublicLinksListStatusOptions): PublicLinksListStatus => {
  if (count > 0) return "ready";
  if (failed) return "failed";

  return settled ? "ready" : "loading";
};

interface ZeroListStateOptions {
  readonly items: ReadonlyArray<PublicLinkListItem>;
  readonly page: {
    readonly details: { readonly type: QueryResultDetails["type"] };
    readonly growing: boolean;
    readonly requestMore: () => void;
  };
}

export const zeroListState = ({ items, page }: ZeroListStateOptions) =>
  ({
    items,
    status: publicLinksListStatus({
      failed: page.details.type === "error",
      settled: page.details.type === "complete",
      count: items.length,
    }),
    loadingMore: page.growing,
    loadMore: page.requestMore,
  }) satisfies PublicLinksListState;
