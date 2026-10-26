import type { ActivityLinkFocus } from "@reintersect/effect/schema";
import type { ActivityEntry } from "./types";
import {
  callPath,
  callRecapPath,
  chatMessagePath,
  circlePath,
  conversationPath,
  formatChatMessagePermalinkHash,
  formatMessagePermalinkHash,
  formatReplyPermalinkHash,
  personPath,
} from "@reintersect/effect/schema";
import { Match, Option, pipe } from "effect";
import { isOwnPromiseItem } from "./activityEntry";

const RECAP_REASONS: ReadonlySet<ActivityEntry["reason"]> = new Set([
  "callSummary",
  "callRecapToSend",
]);

const inCircle = ({ circle, postId }: ActivityEntry) =>
  Option.all({
    teamSlug: Option.map(Option.fromNullable(circle), ({ slug }) => slug),
    postId: Option.fromNullable(postId),
  });

const chatMessageHash = ({ postId, subjectId }: ActivityEntry) =>
  postId === null
    ? formatChatMessagePermalinkHash(subjectId)
    : formatReplyPermalinkHash({ replyId: subjectId });

export const activityHash = (entry: ActivityEntry) => {
  if (entry.subjectKind === "chatMessage") return chatMessageHash(entry);
  if (entry.target === null) return "";

  return Match.value(entry.subjectKind).pipe(
    Match.when("conversation", () => formatReplyPermalinkHash({ replyId: entry.target ?? "" })),
    Match.when("dm", () => formatMessagePermalinkHash(entry.target ?? "")),
    Match.orElse(() => ""),
  );
};

export const activityFocusHash = (entry: ActivityEntry, focus: ActivityLinkFocus) => {
  const target = focus.target ?? null;

  if (entry.subjectKind === "chatMessage") {
    return target === null
      ? chatMessageHash(entry)
      : chatMessageHash({ ...entry, subjectId: target });
  }

  return activityHash({ ...entry, target });
};

export const activityFullHref = (entry: ActivityEntry): string | null =>
  Match.value(entry.subjectKind).pipe(
    Match.whenOr("conversation", "decision", () =>
      pipe(
        inCircle(entry),
        Option.map((path) => `${conversationPath(path)}${activityHash(entry)}`),
        Option.getOrNull,
      ),
    ),
    Match.when("chatMessage", () =>
      pipe(
        Option.fromNullable(entry.circle),
        Option.map(({ slug }) => chatMessagePath({ teamSlug: slug, messageId: entry.subjectId })),
        Option.getOrNull,
      ),
    ),
    Match.when("dm", () => `${personPath({ personId: entry.subjectId })}${activityHash(entry)}`),
    Match.when("agentChat", () => `/agents/${entry.subjectId}`),
    Match.when("call", () =>
      pipe(
        inCircle(entry),
        Option.map((path) =>
          RECAP_REASONS.has(entry.reason)
            ? callRecapPath({ ...path, callId: entry.subjectId })
            : callPath({ ...path, callId: entry.subjectId }),
        ),
        Option.getOrNull,
      ),
    ),
    Match.when("integration", () => "/settings/workspace/integrations"),
    Match.when("circle", () =>
      pipe(
        Option.fromNullable(entry.circle),
        Option.map(({ slug }) => circlePath({ teamSlug: slug })),
        Option.getOrNull,
      ),
    ),
    Match.when("appPublishRequest", () => `/apps/install?publish=${entry.subjectId}`),
    Match.orElse(() => null),
  );

const inChatCircle = ({ circle }: ActivityEntry) => circle?.chat === true;

const DETAIL_PANE_KINDS: ReadonlySet<ActivityEntry["subjectKind"]> = new Set([
  "agentChat",
  "dm",
  "circle",
  "call",
  "moveRequest",
  "appPublishRequest",
  "integration",
  "appStream",
]);

export const hasDetailPaneAction = ({ subjectKind }: Pick<ActivityEntry, "subjectKind">) =>
  subjectKind !== "agentChat" && subjectKind !== "dm" && DETAIL_PANE_KINDS.has(subjectKind);

export const hasLiveHost = (entry: ActivityEntry) =>
  ((entry.subjectKind === "conversation" || entry.subjectKind === "decision") &&
    inChatCircle(entry) &&
    entry.postId !== null) ||
  (entry.subjectKind === "chatMessage" && inChatCircle(entry)) ||
  isOwnPromiseItem(entry) ||
  DETAIL_PANE_KINDS.has(entry.subjectKind);
