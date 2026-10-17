import type { TTL } from "@reintersect/database/zero";
import type { CircleTeamInput } from "@/components/circlesAll/circleSignals";
import type { PrefetchJob, PrefetchPriority, PreloadHandle, Zero } from "@/lib/prefetch/types";
import { queries } from "@reintersect/zero";
import { Match } from "effect";
import { conversationPanePrefetchJob } from "@/components/circleChat/circleChatPrefetchJobs";
import { ZERO_LIST_PAGE_SIZE } from "@/components/zero";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

export type ConversationSurface = "chat" | "legacy" | "unknown";

interface SurfaceOfOptions {
  readonly chatEnabled: boolean;
  readonly team: Pick<CircleTeamInput, "kind" | "external"> | undefined;
}

export const conversationSurfaceOf = ({ chatEnabled, team }: SurfaceOfOptions) => {
  if (!chatEnabled) return "legacy";
  if (team === undefined) return "unknown";
  if (team.kind !== "chat") return "legacy";

  return team.external ? "unknown" : "chat";
};

export interface ConversationTarget {
  readonly postId: string;
  readonly teamId?: string;
  readonly surface: ConversationSurface;
  readonly replyId?: string;
}

interface LegacyCursor {
  readonly id: string;
  readonly sortPath: string;
}

interface LegacyPageOptions {
  readonly postId: string;
  readonly teamId: string;
  readonly dir: "forward" | "backward";
  readonly start: LegacyCursor | null;
  readonly limit: number;
}

export const legacyConversationPage = ({ postId, teamId, dir, start, limit }: LegacyPageOptions) =>
  queries.events.conversationEvents({
    dir,
    limit,
    postId,
    teamId,
    start,
    inclusive: dir === "forward" && start !== null,
  });

interface SurfaceOptions {
  readonly zero: Zero;
  readonly postId: string;
  readonly teamId: string;
  readonly replyId: string | undefined;
  readonly options: { readonly ttl: TTL };
}

interface LandingHold {
  pages: ReadonlyArray<PreloadHandle>;
}

const preloadLegacyLanding = ({ zero, postId, teamId, replyId, options }: SurfaceOptions) => {
  if (replyId === undefined) {
    return zero.preload(
      legacyConversationPage({
        postId,
        teamId,
        dir: "forward",
        start: null,
        limit: ZERO_LIST_PAGE_SIZE,
      }),
      options,
    );
  }

  const view = zero.materialize(
    queries.events.conversationEventByRowKey({ postId, teamId, rowKey: replyId }),
    options,
  );
  const hold: LandingHold = { pages: [] };
  const unsubscribe = view.addListener((row) => {
    if (row === undefined || hold.pages.length > 0) return;

    const start = { id: row.id, sortPath: row.sortPath };

    hold.pages = [
      zero.preload(
        legacyConversationPage({
          postId,
          teamId,
          dir: "forward",
          start,
          limit: ZERO_LIST_PAGE_SIZE,
        }),
        options,
      ),
      zero.preload(
        legacyConversationPage({
          postId,
          teamId,
          dir: "backward",
          start,
          limit: ZERO_LIST_PAGE_SIZE,
        }),
        options,
      ),
    ];
  });

  return {
    cleanup: () => {
      unsubscribe();
      view.destroy();
      for (const { cleanup } of hold.pages) cleanup();
    },
  };
};

const preloadPane = ({ zero, postId, teamId, replyId, options }: SurfaceOptions) => [
  ...conversationPanePrefetchJob({ teamId, postId }).run(zero),
  ...(replyId === undefined
    ? []
    : [zero.preload(queries.circleChat.paneEvent({ teamId, postId, rowKey: replyId }), options)]),
];

const preloadSurface = (surface: ConversationSurface, options: SurfaceOptions) =>
  Match.value(surface).pipe(
    Match.when("chat", () => preloadPane(options)),
    Match.when("legacy", () => [preloadLegacyLanding(options)]),
    Match.when("unknown", () => []),
    Match.exhaustive,
  );

export const conversationPrefetchJob = (
  { postId, teamId, surface, replyId }: ConversationTarget,
  priority: PrefetchPriority = "intent",
): PrefetchJob => ({
  key: `conversation:${postId}:${surface}:${replyId ?? ""}`,
  priority,
  run: (zero) => {
    const options = { ttl: PREFETCH_TTL[priority] };
    const post = [
      zero.preload(queries.posts.reference({ postId }), options),
      zero.preload(queries.posts.thisPost({ postId }), options),
      zero.preload(queries.conversationNudges.dismissalsForPost({ postId }), options),
    ];

    return teamId === undefined
      ? post
      : [
          ...post,
          zero.preload(queries.circleChat.membership({ teamId }), options),
          zero.preload(queries.ai.conversationsForPost({ postId, teamId }), options),
          ...preloadSurface(surface, { zero, postId, teamId, replyId, options }),
        ];
  },
});
