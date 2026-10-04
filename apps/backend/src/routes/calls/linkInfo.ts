import type { Call } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { loadPresentPeople, requireRow } from "@reintersect/effect/calls";
import { CallLinkInvalidError } from "@reintersect/effect/errors";
import { Effect, Option, pipe } from "effect";
import { BetterAuth } from "#services/index";
import { assertGuestCircleWritable } from "./guestJoin";

interface MemberPathOptions {
  readonly call: Pick<Call, "id" | "postId" | "teamId" | "organizationId">;
  readonly teamSlug: string;
}

const memberPathForSession = Effect.fn("calls.linkInfo.memberPath")(function* ({
  call,
  teamSlug,
}: MemberPathOptions) {
  const auth = yield* BetterAuth;
  const db = yield* PrismaService;

  const userId = yield* auth.session.get().pipe(
    Effect.map(({ user }) => Option.fromNullable(user?.id)),
    Effect.catchTag("BetterAuthError", () => Effect.succeedNone),
  );
  const membership = yield* Option.match(userId, {
    onNone: () => Effect.succeedNone,
    onSome: (id) =>
      db.teamMember
        .findFirst({
          where: {
            teamId: call.teamId,
            disabled: false,
            member: { userId: id, organizationId: call.organizationId, deactivated: false },
          },
          select: { id: true },
        })
        .pipe(Effect.map(Option.fromNullable)),
  });

  return pipe(
    membership,
    Option.as(`/circles/${teamSlug}/conversation/${call.postId}/call/${call.id}`),
    Option.getOrNull,
  );
});

export const loadCallLinkInfo = Effect.fn("calls.loadCallLinkInfo")(function* (shareToken: string) {
  const db = yield* PrismaService;

  const call = yield* db.call
    .findUnique({
      where: { shareToken },
      include: {
        team: { select: { slug: true } },
        organization: { select: { name: true } },
      },
    })
    .pipe(requireRow(() => new CallLinkInvalidError({ reason: "unknown" })));

  yield* Effect.annotateCurrentSpan("call.id", call.id);
  yield* assertGuestCircleWritable(call.teamId);

  const memberPath = yield* memberPathForSession({ call, teamSlug: call.team.slug });
  const present = yield* loadPresentPeople(call.id);

  return {
    status: call.status,
    scheduledFor: call.scheduledFor?.getTime() ?? null,
    title: call.title,
    workspaceName: call.organization.name,
    present,
    memberPath,
  };
});
