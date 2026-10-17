import type { PermalinkPathTarget } from "@reintersect/effect/schema/permalinkUrls";
import type { HomeJobOptions } from "@/components/home/homeTargetPrefetch";
import type { HomePrefetchRef } from "@/components/home/useHomePrefetch";
import type { PrefetchJob } from "@/lib/prefetch/types";
import { parsePermalinkPath } from "@reintersect/effect/schema/permalinkUrls";
import { parsePermalinkHash } from "@reintersect/effect/schema/replyPermalink";
import { Array, Match, Option, pipe } from "effect";
import {
  activityNeedsYouPrefetchJob,
  activitySubjectPrefetchJob,
} from "@/components/activity/activityTabPrefetch";
import { callRecapPrefetchJob } from "@/components/calls/recap/callRecapPrefetch";
import {
  circleChatPrefetchJob,
  dmPrefetchJob,
} from "@/components/circleChat/circleChatPrefetchJobs";
import { homeCircleChatJob, homeConversationJob } from "@/components/home/homeTargetPrefetch";
import { agentConversationPrefetchJob } from "@/lib/prefetch/destinations/agentConversation";
import { trustedRedirectUrl } from "@/lib/routes";

const ACTIVITY_PATH = "/activity";

const CIRCLE_PANE_PARAM = "c";

interface LinkOptions extends HomeJobOptions {
  readonly url: URL;
}

const teamIdBySlug = (teamSlug: string, { context }: HomeJobOptions) =>
  Option.getOrUndefined(
    Option.map(
      Array.findFirst(context.circleSignals, ({ team }) => team.slug === teamSlug),
      ({ teamId }) => teamId,
    ),
  );

const replyIdOf = (url: URL) => {
  const target = parsePermalinkHash(url.hash);

  return target?.kind === "reply" || target?.kind === "subreply" ? target.replyId : undefined;
};

const conversationJob = (
  { postId, teamSlug }: { readonly postId: string; readonly teamSlug: string },
  link: LinkOptions,
) =>
  homeConversationJob(
    { postId, teamId: teamIdBySlug(teamSlug, link), replyId: replyIdOf(link.url) },
    link,
  );

const circleJob = (teamSlug: string, link: LinkOptions) => {
  const pane = link.url.searchParams.get(CIRCLE_PANE_PARAM);
  if (pane !== null) return conversationJob({ postId: pane, teamSlug }, link);

  const signal = Array.findFirst(link.context.circleSignals, ({ team }) => team.slug === teamSlug);
  const hash = parsePermalinkHash(link.url.hash);

  return Option.getOrNull(
    Option.flatMap(signal, (circle) =>
      hash?.kind === "chatMessage" && link.context.chatEnabled
        ? Option.some(
            circleChatPrefetchJob(
              { kind: "message", teamId: circle.teamId, messageId: hash.messageId },
              link.priority,
            ),
          )
        : Option.fromNullable(homeCircleChatJob(circle, link)),
    ),
  );
};

const permalinkJob = (target: PermalinkPathTarget, link: LinkOptions) =>
  Match.value(target).pipe(
    Match.when({ kind: "person" }, ({ personId }) => dmPrefetchJob(personId, link.priority)),
    Match.when({ kind: "circle" }, ({ teamSlug }) => circleJob(teamSlug, link)),
    Match.when({ kind: "conversation" }, (conversation) => conversationJob(conversation, link)),
    Match.when({ kind: "call" }, (call) => conversationJob(call, link)),
    Match.when({ kind: "callRecap" }, ({ callId }) => callRecapPrefetchJob(callId, link.priority)),
    Match.when({ kind: "agentConversation" }, ({ conversationId }) =>
      agentConversationPrefetchJob({ conversationId }, link.priority),
    ),
    Match.orElse(() => null),
  );

const activityJob = ({ url, context, priority }: LinkOptions) =>
  pipe(
    Option.fromNullable(url.searchParams.get("subject")),
    Option.match({
      onNone: () => activityNeedsYouPrefetchJob(priority),
      onSome: (subjectKey) =>
        activitySubjectPrefetchJob({ subjectKey, chatEnabled: context.chatEnabled }, priority),
    }),
  );

export const homeHrefPrefetchJob = (href: string, job: HomeJobOptions): PrefetchJob | null => {
  const url = trustedRedirectUrl(href);
  if (url === null) return null;
  if (url.pathname === ACTIVITY_PATH) return activityJob({ ...job, url });

  const target = parsePermalinkPath(url.pathname);

  return target === undefined ? null : permalinkJob(target, { ...job, url });
};

export const HOME_LINE_PREFETCH_LIMIT = 8;

interface LineJobsOptions {
  readonly hrefs: ReadonlyArray<string>;
  readonly context: HomePrefetchRef;
}

export const homeLineLikelyJobs = ({ hrefs, context }: LineJobsOptions) =>
  Array.map(
    Array.take(Array.dedupe(hrefs), HOME_LINE_PREFETCH_LIMIT),
    (href): PrefetchJob => ({
      key: `home-line:${href}`,
      priority: "likely",
      run: (zero) =>
        homeHrefPrefetchJob(href, { context: context.current, priority: "likely" })?.run(zero) ??
        [],
    }),
  );
