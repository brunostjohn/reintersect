import type { MemoryMemberDirectorySource } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { profileName } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe } from "effect";

export const MEMORY_MEMBER_DIRECTORY_LIMIT = 150;

export interface MemoryMemberDirectoryOptions {
  readonly excludedMemberIds: ReadonlyArray<string>;
  readonly handleOffset: number;
  readonly organizationId: string;
}

export const buildMemoryMemberDirectory = Effect.fn("memory.memberDirectory")(function* ({
  excludedMemberIds,
  handleOffset,
  organizationId,
}: MemoryMemberDirectoryOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.member.findMany({
    where: {
      organizationId,
      deactivated: false,
      id: { notIn: [...Array.dedupe(excludedMemberIds)] },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: MEMORY_MEMBER_DIRECTORY_LIMIT,
    select: { id: true, user: { select: { firstName: true, lastName: true } } },
  });
  const named = Array.filterMap(rows, ({ id, user }) =>
    pipe(
      Option.liftPredicate(profileName(user), (name) => name.length > 0),
      Option.map((name) => ({ memberId: id, name })),
    ),
  );

  return {
    members: named.map(
      ({ name }, index): MemoryMemberDirectorySource => ({
        handle: `m${handleOffset + index + 1}`,
        name,
      }),
    ),
    memberIdentities: named.map(({ memberId }, index) => ({
      handle: `m${handleOffset + index + 1}`,
      memberId,
    })),
  };
});

export type MemoryMemberDirectory = Effect.Effect.Success<
  ReturnType<typeof buildMemoryMemberDirectory>
>;
