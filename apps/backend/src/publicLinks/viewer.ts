import type { ActivitySession } from "@reintersect/database";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { PublicLinkKind } from "@reintersect/effect/types";
import type { ShareViewerIdentity } from "#routes/calls/viewerCall";
import type { ShareViewerCall } from "#schema/shareViewer";
import type { LiveLink } from "./liveness";
import {
  agentConversationAccessibleBy,
  PrismaService,
  teamAccessibleBy,
} from "@reintersect/database";
import {
  agentConversationPath,
  chatMessagePath,
  conversationPath,
  formatDecisionPermalinkHash,
  getOpenInWorkspacePermalink,
  storyPath,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Match, Option } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { resolveLiveLink } from "./liveness";

const NOT_A_MEMBER: ShareViewerCall = { member: false };

const WORKSPACE_HOME_PATH = "/";

const PASSPORT_PATH = "/passport";

const SOURCE_CIRCLE_SELECT = { slug: true, name: true, emoji: true } satisfies Prisma.TeamSelect;

const READABLE_SOURCE_SELECT = {
  agentConversationId: true,
  decisionId: true,
  post: { select: { id: true, mergedIntoPostId: true, team: { select: SOURCE_CIRCLE_SELECT } } },
  message: { select: { id: true, team: { select: SOURCE_CIRCLE_SELECT } } },
} satisfies Prisma.PublicLinkSelect;

interface DecisionHashOptions {
  readonly kind: PublicLinkKind;
  readonly decisionId: string | null;
}

const decisionHash = ({ kind, decisionId }: DecisionHashOptions) =>
  kind === "decision" && decisionId !== null ? formatDecisionPermalinkHash(decisionId) : "";

interface InAppTargetOptions {
  readonly kind: PublicLinkKind;
  readonly title: string;
  readonly source: Prisma.PublicLinkGetPayload<{ select: typeof READABLE_SOURCE_SELECT }>;
}

const inAppTarget = ({ kind, title, source }: InAppTargetOptions) =>
  Option.fromNullable(source.post).pipe(
    Option.map((post) => ({
      path: `${conversationPath({ postId: post.mergedIntoPostId ?? post.id, teamSlug: post.team.slug })}${decisionHash({ kind, decisionId: source.decisionId })}`,
      circle: { name: post.team.name, emoji: post.team.emoji },
    })),
    Option.orElse(() =>
      Option.flatMap(Option.fromNullable(source.message), ({ id, team }) =>
        Option.map(Option.fromNullable(team), ({ slug, name, emoji }) => ({
          path: chatMessagePath({ teamSlug: slug, messageId: id }),
          circle: { name, emoji },
        })),
      ),
    ),
    Option.orElse(() =>
      Option.map(Option.fromNullable(source.agentConversationId), (conversationId) => ({
        path: agentConversationPath({ conversationId }),
        circle: { name: title, emoji: "" },
      })),
    ),
  );

interface SourceTargetOptions {
  readonly link: LiveLink;
  readonly session: ActivitySession;
}

const readableSourceTarget = Effect.fn("publicLinks.viewer.sourceTarget")(function* ({
  link,
  session,
}: SourceTargetOptions) {
  const db = yield* PrismaService;

  const source = yield* db.publicLink.findFirst({
    where: {
      id: link.id,
      OR: [
        { post: { team: teamAccessibleBy(session) } },
        { message: { team: teamAccessibleBy(session) } },
        { agentConversation: agentConversationAccessibleBy(session) },
      ],
    },
    select: READABLE_SOURCE_SELECT,
  });

  return Option.flatMap(Option.fromNullable(source), (readable) =>
    inAppTarget({ kind: link.kind, title: link.title, source: readable }),
  );
});

const passportTarget = ({ link, session }: SourceTargetOptions) =>
  Option.some({
    path: session.memberId === link.passportMemberId ? PASSPORT_PATH : WORKSPACE_HOME_PATH,
    circle: { name: link.organization.name, emoji: "" },
  });

const storyTarget = Effect.fn("publicLinks.viewer.storyTarget")(function* ({
  link,
  session,
}: SourceTargetOptions) {
  const access = yield* StoryAccess;

  if (link.story === null) return Option.none();

  const { id, emoji } = link.story;

  return yield* access.canOpen({ session, storyId: id }).pipe(
    Effect.as(
      Option.some({
        path: storyPath({ storyId: id }),
        circle: { name: link.title, emoji: emoji ?? "" },
      }),
    ),
    Effect.catchTag("StoryNotFoundError", () => Effect.succeedNone),
  );
});

export interface ReadPublicLinkViewerOptions extends ShareViewerIdentity {
  readonly token: string;
}

export const readPublicLinkViewer = Effect.fn("publicLinks.viewer.read")(function* ({
  token,
  userId,
  workspaceId,
}: ReadPublicLinkViewerOptions) {
  const db = yield* PrismaService;

  const live = yield* resolveLiveLink(token).pipe(
    Effect.asSome,
    Effect.catchTag("PublicLinkUnavailableError", () => Effect.succeedNone),
  );

  if (Option.isNone(live)) return NOT_A_MEMBER;

  const link = live.value;
  const member = yield* db.member.findFirst({
    where: { organizationId: link.organizationId, userId, deactivated: false },
    select: { id: true },
  });

  if (member === null) return NOT_A_MEMBER;

  const session = { memberId: member.id, orgId: link.organizationId, userId };
  const target = yield* Match.value(link.kind).pipe(
    Match.when("passport", () => Effect.succeed(passportTarget({ link, session }))),
    Match.whenOr("post", "decision", "agentChat", "chatMessage", "chatConversation", () =>
      readableSourceTarget({ link, session }),
    ),
    Match.when("story", () => storyTarget({ link, session })),
    Match.exhaustive,
  );

  if (Option.isNone(target)) return NOT_A_MEMBER;

  const { path, circle } = target.value;
  const otherWorkspace = !Option.contains(workspaceId, link.organizationId);

  return {
    member: true,
    url: otherWorkspace
      ? getOpenInWorkspacePermalink({ origin: appUrl, workspaceId: link.organizationId, path })
      : new URL(path, appUrl).toString(),
    circle,
    workspace: otherWorkspace && link.kind !== "passport" ? { name: link.organization.name } : null,
  } satisfies ShareViewerCall;
});
