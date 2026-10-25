import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { timeZoneLookup } from "#memory/observedOn";

export interface PostMemoryPeopleOptions {
  readonly organizationId: string;
  readonly authorIds: ReadonlyArray<string>;
}

export const loadPostMemoryPeople = Effect.fn("memory.postSource.people")(function* ({
  organizationId,
  authorIds,
}: PostMemoryPeopleOptions) {
  const db = yield* PrismaService;

  const memberRows = yield* db.member.findMany({
    where: { id: { in: [...authorIds] }, organizationId, deactivated: false },
    select: { id: true, timeZone: true, user: { select: { firstName: true, lastName: true } } },
  });
  const timeZoneFor = timeZoneLookup(
    HashMap.fromIterable(
      Array.filterMap(memberRows, ({ id, timeZone }) =>
        Option.map(Option.fromNullable(timeZone), (zone) => [id, zone] as const),
      ),
    ),
    undefined,
  );
  const memberById = HashMap.fromIterable(memberRows.map((row) => [row.id, row] as const));
  const activeMembers = pipe(
    authorIds,
    Array.filterMap((memberId) => HashMap.get(memberById, memberId)),
  );
  const memberHandles = Array.makeBy(activeMembers.length, (index) => `m${index + 1}`);
  const directory = yield* buildMemoryMemberDirectory({
    excludedMemberIds: Array.map(activeMembers, ({ id }) => id),
    handleOffset: activeMembers.length,
    organizationId,
  });
  const handleByMemberId = HashMap.fromIterable(
    Array.zipWith(memberHandles, activeMembers, (handle, member) => [member.id, handle] as const),
  );

  return { activeMembers, directory, handleByMemberId, memberHandles, timeZoneFor };
});
