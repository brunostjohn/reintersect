import type { Headers } from "@effect/platform";
import type { Prisma } from "@reintersect/database/generatedClient";
import { agentConversationAccessibleBy, PrismaService } from "@reintersect/database";
import {
  isPreviewHostname,
  type PreviewAuthorizationRequest,
  type PreviewAuthorizationResponse,
} from "@reintersect/effect/previewUrls";
import { Clock, Effect, Option } from "effect";
import { previewAvailability } from "#previews/availability";
import { previewConfiguration } from "#previews/configuration";
import { renewPreviewLease } from "#previews/lease";
import { BetterAuth } from "#services/betterAuth";

const previewInclude = {
  sandbox: {
    include: {
      conversation: { select: { organizationId: true } },
      secret: { select: { ingressSecret: true } },
    },
  },
  command: { select: { personalEnvironmentIncluded: true, state: true } },
} satisfies Prisma.MemberAgentConversationCodingPreviewInclude;

export type PreviewRecord = Prisma.MemberAgentConversationCodingPreviewGetPayload<{
  include: typeof previewInclude;
}>;

interface OriginAllowedOptions {
  readonly origin: string | null;
  readonly conversationId: string;
  readonly root: string;
  readonly publicPort: string;
}

const originAllowed = Effect.fn("preview.originAllowed")(function* ({
  origin,
  conversationId,
  root,
  publicPort,
}: OriginAllowedOptions) {
  const db = yield* PrismaService;

  if (origin === null) return true;

  const parsed = Option.liftThrowable((value: string) => new URL(value))(origin).pipe(
    Option.filter(
      (url) =>
        url.protocol === "https:" &&
        url.username === "" &&
        url.password === "" &&
        url.port === publicPort &&
        isPreviewHostname(url.hostname, root) &&
        url.origin === origin,
    ),
  );

  if (Option.isNone(parsed)) return false;

  const count = yield* db.memberAgentConversationCodingPreview.count({
    where: { hostname: parsed.value.hostname, sandbox: { conversationId } },
  });

  return count === 1;
});

export const authorizePreview = Effect.fn("preview.authorize")(function* (
  input: PreviewAuthorizationRequest,
  headers: Headers.Headers,
) {
  const db = yield* PrismaService;
  const auth = yield* BetterAuth;

  const configuration = yield* previewConfiguration;
  const now = yield* Clock.currentTimeMillis;

  if (!isPreviewHostname(input.hostname, configuration.root)) {
    return { status: "unavailable", reason: "not_found" } satisfies PreviewAuthorizationResponse;
  }

  const preview = Option.fromNullable(
    yield* db.memberAgentConversationCodingPreview.findUnique({
      where: { hostname: input.hostname },
      include: previewInclude,
    }),
  );

  if (Option.isNone(preview))
    return { status: "unavailable", reason: "not_found" } satisfies PreviewAuthorizationResponse;

  const { sandbox, command } = preview.value;
  const allowedOrigin = input.origin;

  const sourceAllowed = yield* originAllowed({
    origin: input.origin,
    conversationId: sandbox.conversationId,
    root: configuration.root,
    publicPort: configuration.publicPort,
  });

  if (!sourceAllowed)
    return { status: "unavailable", reason: "forbidden" } satisfies PreviewAuthorizationResponse;

  if (input.purpose === "preflight")
    return { status: "preflight", allowedOrigin } satisfies PreviewAuthorizationResponse;

  const { session, user } = yield* auth.session.get(headers, true);

  if (!(session && user)) {
    return { status: "login" } satisfies PreviewAuthorizationResponse;
  }

  const member = Option.fromNullable(
    yield* db.member.findFirst({
      where: {
        userId: user.id,
        organizationId: sandbox.conversation.organizationId,
        deactivated: false,
      },
      select: { id: true },
    }),
  );

  if (Option.isNone(member)) {
    return { status: "unavailable", reason: "forbidden" } satisfies PreviewAuthorizationResponse;
  }

  const access = yield* db.memberAgentConversation.count({
    where: {
      id: sandbox.conversationId,
      organizationId: sandbox.conversation.organizationId,
      AND: [
        agentConversationAccessibleBy({
          memberId: member.value.id,
          userId: user.id,
          orgId: sandbox.conversation.organizationId,
        }),
        ...(command?.personalEnvironmentIncluded
          ? [
              {
                hasMultipleParticipants: false,
                sharedWithMembers: { none: {} },
                sharedWithCircles: { none: {} },
              },
            ]
          : []),
      ],
    },
  });

  if (access !== 1)
    return { status: "unavailable", reason: "forbidden" } satisfies PreviewAuthorizationResponse;

  const availability = previewAvailability({ record: preview.value, now });

  if (availability.status === "unavailable") return availability;

  const expiresAt = yield* renewPreviewLease({
    sandboxId: sandbox.id,
    sandboxName: sandbox.vercelSandboxName,
    runtimeSessionId: availability.runtimeSessionId,
    idleUntil: availability.idleUntil,
    maxUntil: availability.maxUntil,
  });

  if (expiresAt === null)
    return { status: "unavailable", reason: "stopped" } satisfies PreviewAuthorizationResponse;

  const registered = yield* db.memberAgentConversationCodingPreview.findMany({
    where: { sandboxId: sandbox.id },
    select: { port: true, protocol: true, hostname: true },
  });

  const redirectOrigins = registered.map(({ port, protocol, hostname }) => ({
    port,
    protocol,
    origin: `https://${hostname}${configuration.publicPort ? `:${configuration.publicPort}` : ""}`,
  }));

  return {
    status: "authorized",
    target: {
      origin: availability.gatewayOrigin,
      port: preview.value.port,
      protocol: preview.value.protocol,
      secret: availability.secret,
    },
    allowedOrigin,
    redirectOrigins,
  } satisfies PreviewAuthorizationResponse;
});
