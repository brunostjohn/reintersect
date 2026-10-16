import { ReintersectAppTokenInvalidError } from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { readAppBuilderToken } from "@reintersect/effect/services";
import { Effect, Either, Option, pipe, type Redacted } from "effect";
import { reintersectApiErrorFields } from "#public/errors";

const agentTokenInvalid = (message: string) =>
  new ReintersectAppTokenInvalidError(reintersectApiErrorFields(message));

const agentAuthUnavailable = () =>
  new ReintersectApiServiceUnavailableError(
    reintersectApiErrorFields("Agent authentication is temporarily unavailable."),
  );

export const authenticateAppBuilderToken = Effect.fn("apps.builder.authenticate")(function* (
  token: Redacted.Redacted<string>,
) {
  const db = yield* PrismaService;

  const stored = yield* readAppBuilderToken(token).pipe(
    Effect.catchTag("RedisError", () => Effect.fail(agentAuthUnavailable())),
  );
  const grant = yield* Either.fromOption(stored, () =>
    agentTokenInvalid("The agent token is invalid or expired."),
  );
  const member = yield* db.member
    .findUnique({
      where: { id: grant.memberId },
      select: {
        userId: true,
        organizationId: true,
        deactivated: true,
        user: { select: { banned: true } },
      },
    })
    .pipe(Effect.mapError(agentAuthUnavailable));
  const active = pipe(
    Option.fromNullable(member),
    Option.filter(
      (row) =>
        !row.deactivated &&
        row.user.banned !== true &&
        row.userId === grant.userId &&
        row.organizationId === grant.workspaceId,
    ),
  );

  if (Option.isNone(active)) return yield* agentTokenInvalid("The agent's member is inactive.");

  yield* Effect.annotateCurrentSpan({
    "member.id": grant.memberId,
    "conversation.id": grant.conversationId,
  });

  return {
    kind: "agent" as const,
    memberId: grant.memberId,
    userId: grant.userId,
    workspaceId: grant.workspaceId,
    conversationId: grant.conversationId,
  };
});
