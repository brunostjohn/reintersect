import type { ActivityEntry } from "./types";
import {
  getAppStreamLogPageQuery,
  getCircleChatStreamPageQuery,
  getDmMessagesPageQuery,
  queries,
} from "@reintersect/zero";

const SOURCE_AROUND = 2;

const CIRCLE_RECENT_LIMIT = 5;

const CIRCLE_DECIDED_LIMIT = 3;

const APP_LATEST_LIMIT = 3;

const APP_EVENTS_LIMIT = 3;

export type ActivitySourceOrigin =
  | { readonly kind: "dmCall"; readonly personId: string; readonly callId: string }
  | { readonly kind: "circleChat"; readonly teamId: string; readonly messageId: string };

interface DmCursor {
  readonly id: string;
  readonly createdAt: number;
}

interface CallOriginRow {
  readonly id: string;
  readonly dmMemberAId: string | null;
  readonly dmMemberBId: string | null;
}

interface CallSourceOriginOptions {
  readonly entry: Pick<ActivityEntry, "circle" | "subjectId">;
  readonly call: CallOriginRow | undefined;
  readonly viewerId: string;
}

export const circleRecentQuery = (teamId: string) =>
  queries.circleChat.conversations({
    teamId,
    tab: "all",
    limit: CIRCLE_RECENT_LIMIT,
    dir: "backward",
  });

export const circleDecidedQuery = (teamId: string) =>
  queries.circleChat.conversations({
    teamId,
    tab: "all",
    phases: ["decided"],
    limit: CIRCLE_DECIDED_LIMIT,
    dir: "backward",
  });

export const appStreamLatestQuery = (teamId: string, appStreamId: string) =>
  queries.appStreams.conversations({
    teamId,
    appStreamId,
    excludedStreamIds: [],
    limit: APP_LATEST_LIMIT,
    dir: "backward",
    start: null,
  });

export const appStreamEventsQuery = (teamId: string, appStreamId: string) =>
  getAppStreamLogPageQuery({
    teamId,
    streamIds: [appStreamId],
    dir: "backward",
    limit: APP_EVENTS_LIMIT,
    start: null,
  });

export const dmCallAnchor = (personId: string, callId: string) =>
  queries.people.callMessage({ callId, personId });

export const chatMessageAnchor = (teamId: string, messageId: string) =>
  queries.circleChat.streamEntry({ teamId, key: messageId });

export const dmSourcePage = (personId: string, dir: "backward" | "forward", start: DmCursor) =>
  getDmMessagesPageQuery({ personId, dir, limit: SOURCE_AROUND, start });

export const chatSourcePage = (teamId: string, dir: "backward" | "forward", id: string) =>
  getCircleChatStreamPageQuery({ teamId, dir, limit: SOURCE_AROUND, start: { id } });

export const callSourceOrigin = ({
  entry,
  call,
  viewerId,
}: CallSourceOriginOptions): ActivitySourceOrigin | null => {
  if (entry.circle?.chat) {
    return { kind: "circleChat", teamId: entry.circle.id, messageId: entry.subjectId };
  }
  if (!(call?.dmMemberAId && call.dmMemberBId)) return null;

  const personId = call.dmMemberAId === viewerId ? call.dmMemberBId : call.dmMemberAId;

  return { kind: "dmCall", personId, callId: call.id };
};
