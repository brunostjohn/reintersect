import type { Prisma } from "@reintersect/database/generatedClient";
import type { PublicLinkKind } from "@reintersect/effect/types";
import type { ShareViewerIdentity } from "#routes/calls/viewerCall";
import type { ShareViewerCall } from "#schema/shareViewer";
import {
  agentConversationAccessibleBy,
  PrismaService,
  teamAccessibleBy,
} from "@reintersect/database";
import {
  agentConversationPath,
  conversationPath,
  getOpenInWorkspacePermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { resolveLiveLink } from "./liveness";

const NOT_A_MEMBER: ShareViewerCall = { member: false };

const READABLE_SOURCE_SELECT = {
  agentConversationId: true,
  post: { select: { id: true, team: { select: { slug: true, name: true, emoji: true } } } },
} satisfies Prisma.PublicLinkSelect;

interface InAppTargetOptions {
  readonly kind: PublicLinkKind;
  readonly title: string;
  readonly source: Prisma.PublicLinkGetPayload<{ select: typeof READABLE_SOURCE_SELECT }>;
}

const inAppTarget = ({ kind, title, source }: InAppTargetOptions) =>
  Option.fromNullable(source.post).pipe(
    Option.map((post) => ({
      path: `${conversationPath({ postId: post.id, teamSlug: post.team.slug })}${kind === "decision" ? "#decision" : ""}`,
      circle: { name: post.team.name, emoji: post.team.emoji },
    })),
    Option.orElse(() =>
      Option.map(Option.fromNullable(source.agentConversationId), (conversationId) => ({
        path: agentConversationPath({ conversationId }),
        circle: { name: title, emoji: "" },
      })),
    ),
  );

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
  const source = yield* db.publicLink.findFirst({
    where: {
      id: link.id,
      OR: [
        { post: { team: teamAccessibleBy(session) } },
        { agentConversation: agentConversationAccessibleBy(session) },
      ],
    },
    select: READABLE_SOURCE_SELECT,
  });
  const target = Option.flatMap(Option.fromNullable(source), (readable) =>
    inAppTarget({ kind: link.kind, title: link.title, source: readable }),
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
    workspace: otherWorkspace ? { name: link.organization.name } : null,
  } satisfies ShareViewerCall;
});
