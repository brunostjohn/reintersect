import type { ActivityLinkFocus } from "@reintersect/effect/schema";
import type { Href } from "expo-router";
import type { CircleChatMessageTarget } from "@/components/circleChat/circleChatPreload";
import type { ActivityEntry } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match, Option, pipe } from "effect";
import { webHandoffRoute } from "@/lib/routes";
import { isOwnPromiseItem } from "./activityEntry";

export type ActivityTarget =
  | { readonly kind: "route"; readonly href: Href }
  | { readonly kind: "promise" }
  | { readonly kind: "detail"; readonly href: Href | null }
  | { readonly kind: "preview" };

export interface ActivityCallPlace {
  readonly callId: string;
  readonly postId: string;
  readonly teamSlug: string;
}

export interface ActivityVerbAction {
  readonly kind: "join";
  readonly call: ActivityCallPlace;
}

const RECAP_REASONS: ReadonlySet<ActivityEntry["reason"]> = new Set([
  "callSummary",
  "callRecapToSend",
]);

export const opensCallRecap = ({ reason }: Pick<ActivityEntry, "reason">) =>
  RECAP_REASONS.has(reason);

const inCircle = ({ circle, postId, subjectKind, subjectId }: ActivityEntry) =>
  Option.all({
    teamSlug: Option.map(Option.fromNullable(circle), ({ slug }) => slug),
    postId: Option.fromNullable(postId ?? (subjectKind === "conversation" ? subjectId : null)),
  });

interface ConversationHrefOptions {
  readonly entry: ActivityEntry;
  readonly postId: string;
  readonly extra: Readonly<Record<string, string>>;
}

const conversationHref = ({ entry, postId, extra }: ConversationHrefOptions): Href => ({
  pathname: "/conversation/[id]",
  params: { id: postId, ...extra, activity: entry.id },
});

const circleHref = (entry: ActivityEntry, slug: string): Href => ({
  pathname: "/circle/[slug]",
  params: { slug, message: entry.subjectId, activity: entry.id },
});

const chatMessageHref = (entry: ActivityEntry) =>
  Option.map(Option.fromNullable(entry.circle), ({ slug, chat }) =>
    chat && entry.postId !== null
      ? conversationHref({ entry, postId: entry.postId, extra: { replyId: entry.subjectId } })
      : circleHref(entry, slug),
  );

interface PersonHrefOptions {
  readonly entry: ActivityEntry;
  readonly personId: string;
  readonly message: string | null;
}

const personHref = ({ entry, personId, message }: PersonHrefOptions): Href => ({
  pathname: "/person/[id]",
  params: { id: personId, ...(message === null ? {} : { message }), activity: entry.id },
});

export const recapHref = (entry: ActivityEntry): Href => ({
  pathname: "/call/[callId]/summary",
  params: { callId: entry.subjectId, activity: entry.id },
});

const callHref = (entry: ActivityEntry) =>
  Option.map(inCircle(entry), ({ postId }) =>
    opensCallRecap(entry)
      ? recapHref(entry)
      : conversationHref({ entry, postId, extra: { call: entry.subjectId } }),
  );

const appStreamHref = (entry: ActivityEntry, slug: string): Href => ({
  pathname: "/circle/[slug]/app-streams",
  params: { slug, stream: entry.subjectId, activity: entry.id },
});

const agentHref = (entry: ActivityEntry): Href => ({
  pathname: "/agent/[id]",
  params: { id: entry.subjectId, activity: entry.id },
});

export const modelAccountSettingsHref = (entry: ActivityEntry): Href => ({
  pathname: entry.target === "shared" ? "/settings/agents/providers" : "/settings/agents/workspace",
  params: { activity: entry.id },
});

const integrationsHref = (entry: ActivityEntry): Href => ({
  pathname: "/settings/integrations",
  params: { activity: entry.id },
});

const storyHref = ({ subjectId }: ActivityEntry) =>
  webHandoffRoute(`/stories/${encodeURIComponent(subjectId)}`);

export const activityRoute = (entry: ActivityEntry) =>
  Match.value(entry.subjectKind).pipe(
    Match.whenOr("conversation", "decision", () =>
      Option.map(inCircle(entry), ({ postId }) =>
        conversationHref({
          entry,
          postId,
          extra: entry.target === null ? {} : { replyId: entry.target },
        }),
      ),
    ),
    Match.when("chatMessage", () => chatMessageHref(entry)),
    Match.when("dm", () =>
      Option.some(personHref({ entry, personId: entry.subjectId, message: entry.target })),
    ),
    Match.when("agentChat", () => Option.some(agentHref(entry))),
    Match.when("call", () => callHref(entry)),
    Match.when("integration", () => Option.some(integrationsHref(entry))),
    Match.when("modelAccount", () => Option.some(modelAccountSettingsHref(entry))),
    Match.when("appStream", () =>
      Option.map(Option.fromNullable(entry.circle), ({ slug }) => appStreamHref(entry, slug)),
    ),
    Match.when("circle", () =>
      Option.map(Option.fromNullable(entry.circle), ({ slug }) => ({
        pathname: "/circle/[slug]" as const,
        params: { slug, activity: entry.id },
      })),
    ),
    Match.when("moveRequest", () =>
      Option.map(Option.fromNullable(entry.actor), ({ id }) =>
        personHref({ entry, personId: id, message: null }),
      ),
    ),
    Match.when("story", () => Option.some(storyHref(entry))),
    Match.orElse(() => Option.none<Href>()),
  );

export const focusedActivityEntry = (
  entry: ActivityEntry,
  focus: ActivityLinkFocus | null,
): ActivityEntry => {
  if (focus === null) return entry;

  const target = focus.target ?? null;

  if (entry.subjectKind !== "chatMessage") return { ...entry, target };

  return target === null ? entry : { ...entry, subjectId: target };
};

const DETAIL_KINDS: ReadonlySet<ActivityEntry["subjectKind"]> = new Set([
  "call",
  "integration",
  "modelAccount",
  "appStream",
  "circle",
  "moveRequest",
]);

export const opensDetailSheet = ({
  subjectKind,
  unavailable,
}: Pick<ActivityEntry, "subjectKind" | "unavailable">) =>
  DETAIL_KINDS.has(subjectKind) && !unavailable;

export const activityTarget = (entry: ActivityEntry): ActivityTarget => {
  if (isOwnPromiseItem(entry)) return { kind: "promise" };
  if (opensDetailSheet(entry)) {
    return { kind: "detail", href: Option.getOrNull(activityRoute(entry)) };
  }

  return Option.match(activityRoute(entry), {
    onNone: (): ActivityTarget => ({ kind: "preview" }),
    onSome: (href): ActivityTarget => ({ kind: "route", href }),
  });
};

export const activityOpenLabel = (entry: ActivityEntry) =>
  Match.value(entry.subjectKind).pipe(
    Match.when("moveRequest", () => m.activity_open_dm()),
    Match.when("call", () =>
      opensCallRecap(entry) ? m.activity_open_recap() : m.activity_open_call(),
    ),
    Match.whenOr("integration", "modelAccount", () => m.activity_open_settings()),
    Match.when("circle", () => m.activity_open_circle()),
    Match.when("appStream", () => m.activity_open_app()),
    Match.orElse(() => m.activity_open_message()),
  );

export const activityChatLanding = (entry: ActivityEntry) =>
  pipe(
    Option.fromNullable(entry.circle),
    Option.filter(
      ({ chat }) =>
        chat &&
        entry.subjectKind === "chatMessage" &&
        entry.postId === null &&
        !isOwnPromiseItem(entry),
    ),
    Option.map(
      ({ id }): CircleChatMessageTarget => ({
        kind: "message",
        teamId: id,
        messageId: entry.subjectId,
      }),
    ),
  );

export const activityVerbAction = (entry: ActivityEntry) => {
  if (entry.verb !== "join" || entry.subjectKind !== "call") return null;

  return pipe(
    inCircle(entry),
    Option.map(
      ({ postId, teamSlug }): ActivityVerbAction => ({
        kind: "join",
        call: { callId: entry.subjectId, postId, teamSlug },
      }),
    ),
    Option.getOrNull,
  );
};
