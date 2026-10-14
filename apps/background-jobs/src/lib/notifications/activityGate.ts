import { PrismaService } from "@reintersect/database";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { Array, Effect, HashSet, Option } from "effect";

export const activityInstalled = Effect.map(Effect.serviceOption(CircleChatFlag), Option.isSome);

export const activityMemberIds = Effect.fn("activity.gate.members")(function* (
  memberIds: ReadonlyArray<string>,
) {
  const flag = yield* Effect.serviceOption(CircleChatFlag);

  if (Option.isNone(flag) || Array.isEmptyReadonlyArray(memberIds)) {
    return HashSet.empty<string>();
  }

  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { id: { in: Array.dedupe(memberIds) } },
    select: { id: true, organizationId: true },
  });
  const enabledOrganizations = yield* Effect.filter(
    Array.dedupe(Array.map(members, ({ organizationId }) => organizationId)),
    (organizationId) => flag.value.isEnabled(organizationId),
  );

  return HashSet.fromIterable(
    Array.filterMap(members, ({ id, organizationId }) =>
      Array.contains(enabledOrganizations, organizationId) ? Option.some(id) : Option.none(),
    ),
  );
});
