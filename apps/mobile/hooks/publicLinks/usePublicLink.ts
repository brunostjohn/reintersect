import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import { useQuery } from "@reintersect/database/zero/react";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { publicLinkFreshness } from "@reintersect/effect/publicLinks";
import { getPublicLinkPermalink } from "@reintersect/effect/schema/permalinkUrls";
import { queries } from "@reintersect/zero";
import { Match } from "effect";
import { SHARE_URL } from "@/lib/constants";
import { usePublicLinkGate } from "./usePublicLinkGate";
import { usePublicLinkWrites } from "./usePublicLinkWrites";

interface PendingOptions {
  readonly creating: boolean;
  readonly updating: boolean;
}

const sourceIdOf = (source: PublicLinkSource) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ postId }) => postId,
      decision: ({ postId }) => postId,
      agentChat: ({ conversationId }) => conversationId,
      passport: ({ memberId }) => memberId,
      chatMessage: ({ messageId }) => messageId,
      chatConversation: ({ postId }) => postId,
      story: ({ storyId }) => storyId,
    }),
  );

const pendingOf = ({ creating, updating }: PendingOptions) => {
  if (updating) return "update";
  if (creating) return "create";

  return null;
};

export const usePublicLink = (source: PublicLinkSource | undefined) => {
  const target = source && { kind: source.kind, sourceId: sourceIdOf(source) };
  const gate = usePublicLinkGate(source);
  const [sourceLink, sourceLinkDetails] = useQuery(
    source !== undefined &&
      source.kind !== "agentChat" &&
      queries.publicLinks.forSource({ kind: source.kind, sourceId: sourceIdOf(source) }),
  );
  const [chat, chatDetails] = useQuery(
    source?.kind === "agentChat" &&
      queries.publicLinks.forChat({ conversationId: source.conversationId }),
  );
  const { link, linkDetails } =
    source?.kind === "agentChat"
      ? { link: chat?.publicLink, linkDetails: chatDetails }
      : { link: sourceLink, linkDetails: sourceLinkDetails };
  const { shown, inFlight, create, update, setIncludeReplies, stop } = usePublicLinkWrites({
    target,
    link,
  });

  const url =
    link === undefined || shown.token === null
      ? null
      : getPublicLinkPermalink({ origin: SHARE_URL, kind: link.kind, token: shown.token });
  const sharerName =
    link === undefined || link.createdById === gate.memberId
      ? null
      : userDisplayName(link.createdBy?.user);
  const freshness =
    link === undefined || source === undefined ? null : publicLinkFreshness({ link, source });

  const retry = () => {
    gate.retry();
    if (linkDetails.type === "error") linkDetails.retry();
  };

  return {
    ready:
      source !== undefined && gate.ready && (linkDetails.type === "complete" || link !== undefined),
    shareable: gate.shareable,
    workspaceEnabled: gate.workspaceEnabled,
    loadFailed: gate.failed || linkDetails.type === "error",
    link,
    url,
    pending: pendingOf({
      creating: inFlight.create || shown.placeholder,
      updating: inFlight.rotate || shown.rotatingFrom !== null,
    }),
    sharerName,
    freshness,
    create,
    update,
    setIncludeReplies,
    stop,
    retry,
  };
};

export type PublicLinkState = ReturnType<typeof usePublicLink>;
