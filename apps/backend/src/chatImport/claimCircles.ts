import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { importedCircleAdmits } from "@reintersect/zero/chatImport/privacy";
import { Array, Effect, Option } from "effect";

interface ClaimedPerson {
  readonly importId: string;
  readonly sourceUserId: string;
}

interface AddClaimedPeopleToCirclesOptions {
  readonly memberId: string;
  readonly people: ReadonlyArray<ClaimedPerson>;
  readonly joinedAt: Date;
}

export const addClaimedPeopleToCircles = Effect.fn("chatImport.addClaimedPeopleToCircles")(
  function* ({ memberId, people, joinedAt }: AddClaimedPeopleToCirclesOptions) {
    const db = yield* PrismaService;

    const groups = yield* db.chatImportGroup.findMany({
      where: {
        importId: { in: Array.dedupe(Array.map(people, ({ importId }) => importId)) },
        confirmed: true,
        createSlug: { not: null },
        teamId: { not: null },
      },
      select: {
        importId: true,
        widenedChannelIds: true,
        team: { select: { id: true, visibility: true, latestActivityId: true } },
        channels: {
          where: { decision: { not: "skip" } },
          select: { id: true, isPrivate: true, memberSourceIds: true },
        },
      },
    });
    const teams = Array.filterMap(groups, ({ importId, widenedChannelIds, team, channels }) =>
      Option.filter(Option.fromNullable(team), ({ visibility }) =>
        Array.some(
          people,
          (person) =>
            person.importId === importId &&
            importedCircleAdmits({
              visibility,
              widenedChannelIds,
              sources: channels,
              sourceUserId: person.sourceUserId,
            }),
        ),
      ),
    );

    if (!Array.isNonEmptyReadonlyArray(teams)) return 0;

    const { count } = yield* db.teamMember.createMany({
      data: Array.map(teams, ({ id, latestActivityId }) => ({
        id: createId(),
        teamId: id,
        memberId,
        role: "member" as const,
        disabled: false,
        notificationMode: "all" as const,
        lastSeenActivityId: latestActivityId,
        createdAt: joinedAt,
        updatedAt: joinedAt,
      })),
      skipDuplicates: true,
    });

    yield* Effect.annotateCurrentSpan({ "chat_import.claimed_circles": count });

    return count;
  },
);
