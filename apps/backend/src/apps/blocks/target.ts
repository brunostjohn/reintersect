import type { IntegrationBlockInsertTargetSchema } from "./rpc";
import { PrismaService } from "@reintersect/database";
import { IntegrationBlockTargetNotFoundError } from "@reintersect/effect/services";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Effect, Match, Option } from "effect";

interface ResolveInsertTargetOptions {
  readonly target: typeof IntegrationBlockInsertTargetSchema.Type;
  readonly memberId: string;
  readonly orgId: string;
}

const circleTarget = Effect.fn("integrationBlocks.circleTarget")(function* (
  { circleId, conversationId }: { readonly circleId: string; readonly conversationId?: string },
  { memberId, orgId }: Omit<ResolveInsertTargetOptions, "target">,
) {
  const db = yield* PrismaService;

  const membership = yield* db.teamMember.findFirst({
    where: {
      teamId: circleId,
      memberId,
      disabled: false,
      team: { orgId },
      member: { deactivated: false },
    },
    select: { id: true },
  });

  if (membership === null) {
    return yield* new IntegrationBlockTargetNotFoundError({ target: "circle" });
  }

  yield* assertCircleWritableViaPrisma(circleId);

  const conversation = yield* Effect.transposeMapOption(
    Option.fromNullable(conversationId),
    (postId) =>
      db.teamMessageBoardPost
        .findFirst({ where: { id: postId, teamId: circleId }, select: { id: true } })
        .pipe(
          Effect.flatMap(Effect.fromNullable),
          Effect.orElseFail(
            () => new IntegrationBlockTargetNotFoundError({ target: "conversation" }),
          ),
        ),
  );

  return {
    teamId: circleId,
    appTarget: {
      circleId,
      ...Option.match(conversation, {
        onNone: () => ({}),
        onSome: ({ id }) => ({ conversationId: id }),
      }),
    },
  };
});

const messageTarget = Effect.fn("integrationBlocks.messageTarget")(function* (
  { memberId: otherMemberId }: { readonly memberId: string },
  { orgId }: Omit<ResolveInsertTargetOptions, "target">,
) {
  const db = yield* PrismaService;

  const other = yield* db.member.findFirst({
    where: { id: otherMemberId, organizationId: orgId, deactivated: false },
    select: { id: true },
  });

  if (other === null) return yield* new IntegrationBlockTargetNotFoundError({ target: "member" });

  return { teamId: null, appTarget: {} };
});

export const resolveInsertTarget = ({ target, ...actor }: ResolveInsertTargetOptions) =>
  Match.value(target).pipe(
    Match.when({ kind: "circle" }, (circle) => circleTarget(circle, actor)),
    Match.when({ kind: "message" }, (message) => messageTarget(message, actor)),
    Match.exhaustive,
  );
