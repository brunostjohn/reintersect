import type { ActivityLinkFocus } from "@reintersect/effect/schema";
import type { ActivityEntry } from "./types";
import { m } from "@reintersect/copy/messages";
import {
  appStreamsPath,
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
import { storyPath } from "$lib/components/stories/storiesPage";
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

export const modelAccountSettingsHref = ({ target }: Pick<ActivityEntry, "target">) =>
  target === "shared" ? "/settings/agents" : "/settings/workspace/agents";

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
    Match.when("modelAccount", () => modelAccountSettingsHref(entry)),
    Match.when("circle", () =>
      pipe(
        Option.fromNullable(entry.circle),
        Option.map(({ slug }) => circlePath({ teamSlug: slug })),
        Option.getOrNull,
      ),
    ),
    Match.when(
      "appPublishRequest",
      () => `/apps/install?publish=${encodeURIComponent(entry.subjectId)}`,
    ),
    Match.when("appStream", () =>
      pipe(
        Option.fromNullable(entry.circle),
        Option.map(({ slug }) => appStreamsPath({ teamSlug: slug, streamId: entry.subjectId })),
        Option.getOrNull,
      ),
    ),
    Match.when("moveRequest", () =>
      pipe(
        Option.fromNullable(entry.actor),
        Option.map(({ id }) => personPath({ personId: id })),
        Option.getOrNull,
      ),
    ),
    Match.when("story", () => storyPath(entry.subjectId)),
    Match.orElse(() => null),
  );

export const activityPageHref = ({ subjectKind, subjectId }: ActivityEntry) =>
  subjectKind === "story" ? storyPath(subjectId) : null;

export interface ActivityOpenTarget {
  readonly href: string;
  readonly label: string;
}

export const activityOpenLabel = (entry: ActivityEntry) =>
  Match.value(entry.subjectKind).pipe(
    Match.whenOr("conversation", "decision", () => m.activity_open_conversation()),
    Match.when("chatMessage", () => m.activity_open_message()),
    Match.whenOr("dm", "moveRequest", () => m.activity_open_dm()),
    Match.when("agentChat", () => m.activity_open_agent_chat()),
    Match.when("call", () =>
      RECAP_REASONS.has(entry.reason) ? m.activity_open_recap() : m.activity_open_call(),
    ),
    Match.whenOr("integration", "modelAccount", () => m.activity_open_settings()),
    Match.when("circle", () => m.activity_open_circle()),
    Match.whenOr("appStream", "appPublishRequest", () => m.activity_open_app()),
    Match.when("story", () => m.activity_open_story()),
    Match.orElse(() => m.activity_open_message()),
  );

export const activityOpenTarget = (entry: ActivityEntry): ActivityOpenTarget | null =>
  pipe(
    Option.fromNullable(activityFullHref(entry)),
    Option.map((href) => ({ href, label: activityOpenLabel(entry) })),
    Option.getOrNull,
  );

const inChatCircle = ({ circle }: ActivityEntry) => circle?.chat === true;

const POST_KINDS: ReadonlySet<ActivityEntry["subjectKind"]> = new Set([
  "conversation",
  "decision",
  "chatMessage",
]);

export const activityPostId = ({ subjectKind, subjectId, postId }: ActivityEntry) =>
  postId ?? (subjectKind === "conversation" ? subjectId : null);

export const feedPostOf = (entry: ActivityEntry) =>
  pipe(
    Option.fromNullable(entry.circle),
    Option.filter((circle) => !circle.chat && POST_KINDS.has(entry.subjectKind)),
    Option.flatMap((circle) =>
      Option.map(Option.fromNullable(activityPostId(entry)), (postId) => ({ circle, postId })),
    ),
    Option.getOrNull,
  );

const DETAIL_PANE_KINDS: ReadonlySet<ActivityEntry["subjectKind"]> = new Set([
  "agentChat",
  "dm",
  "circle",
  "call",
  "moveRequest",
  "appPublishRequest",
  "integration",
  "modelAccount",
  "appStream",
]);

export const hasDetailPaneAction = ({ subjectKind }: Pick<ActivityEntry, "subjectKind">) =>
  subjectKind !== "agentChat" && subjectKind !== "dm" && DETAIL_PANE_KINDS.has(subjectKind);

export const hasLiveHost = (entry: ActivityEntry) =>
  ((entry.subjectKind === "conversation" || entry.subjectKind === "decision") &&
    inChatCircle(entry) &&
    activityPostId(entry) !== null) ||
  (entry.subjectKind === "chatMessage" && inChatCircle(entry)) ||
  feedPostOf(entry) !== null ||
  isOwnPromiseItem(entry) ||
  DETAIL_PANE_KINDS.has(entry.subjectKind);

export const showsLiveSource = (entry: ActivityEntry) => !entry.unavailable && hasLiveHost(entry);
