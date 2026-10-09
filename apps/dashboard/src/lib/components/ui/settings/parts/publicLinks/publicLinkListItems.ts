import type { PublicLinkListItem, WorkspacePublicRecap } from "$lib/components/publicLinks/types";
import type {
  PublicLinkCreatorRow,
  PublicLinkRow,
  PublicLinkTeamRow,
  PublicRecapRow,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import {
  agentConversationPath,
  callRecapPath,
  conversationPath,
  getPublicCallRecapPermalink,
  getPublicLinkPermalink,
} from "@reintersect/effect/schema";
import { DateTime, Option } from "effect";

const circleOf = (team: PublicLinkTeamRow) => ({ name: team.name, emoji: team.emoji || null });

const recapTitle = (title: string | null | undefined) =>
  title?.trim() || m.calls_recap_call_title_fallback();

const sharerOf = (creator: PublicLinkCreatorRow | null | undefined) =>
  creator?.user
    ? {
        memberId: creator.id,
        name: userDisplayName(creator.user),
        image: creator.user.image ?? null,
        imageTransformedAt: creator.user.imageTransformedAt ?? null,
      }
    : null;

const linkSourceHref = (link: PublicLinkRow) =>
  link.kind === "agentChat"
    ? Option.map(Option.fromNullable(link.agentConversationId), (conversationId) =>
        agentConversationPath({ conversationId }),
      )
    : Option.map(
        Option.all({
          postId: Option.fromNullable(link.postId),
          team: Option.fromNullable(link.team),
        }),
        ({ postId, team }) => conversationPath({ postId, teamSlug: team.slug }),
      );

export const publicLinkItem = (link: PublicLinkRow, origin: string) =>
  ({
    id: link.id,
    kind: link.kind,
    title: link.title,
    url: getPublicLinkPermalink({ origin, kind: link.kind, token: link.token }),
    sourceHref: Option.getOrNull(linkSourceHref(link)),
    circle: link.team ? circleOf(link.team) : null,
    sharedAt: link.createdAt,
    snapshotAt: link.snapshotAt,
    sharer: sharerOf(link.createdBy),
  }) satisfies PublicLinkListItem;

export const publicRecapItem = (call: PublicRecapRow, origin: string) =>
  Option.map(Option.fromNullable(call.recapShareToken), (token) => {
    const sharedAt = call.recapSharedAt ?? call.createdAt;

    return {
      id: call.id,
      kind: "callRecap",
      title: recapTitle(call.title),
      url: getPublicCallRecapPermalink({ origin, token }),
      sourceHref: call.team
        ? callRecapPath({ teamSlug: call.team.slug, postId: call.postId, callId: call.id })
        : null,
      circle: call.team ? circleOf(call.team) : null,
      sharedAt,
      snapshotAt: sharedAt,
      sharer: null,
    } satisfies PublicLinkListItem;
  });

export const workspaceRecapItem = (recap: WorkspacePublicRecap, origin: string) => {
  const sharedAt = DateTime.toEpochMillis(recap.sharedAt);

  return {
    id: recap.callId,
    kind: "callRecap",
    title: recapTitle(recap.title),
    url: getPublicCallRecapPermalink({ origin, token: recap.token }),
    sourceHref: null,
    circle: recap.circle,
    sharedAt,
    snapshotAt: sharedAt,
    sharer: recap.sharedBy,
  } satisfies PublicLinkListItem;
};
