import type { MemberFavouriteLabels } from "#ai/prompts/index";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { activeCircleWhere } from "#services/reintersectSearch/access";

const labelsInOrder = (
  ids: ReadonlyArray<string | null>,
  labels: HashMap.HashMap<string, string>,
) =>
  pipe(
    ids,
    Array.filterMap((id) =>
      pipe(
        Option.fromNullable(id),
        Option.flatMap((present) => HashMap.get(labels, present)),
      ),
    ),
  );

export const loadMemberFavourites = Effect.fn("memberFavourites.load")(function* () {
  const db = yield* PrismaService;
  const currentUser = yield* CurrentUser;

  const favourites = yield* db.memberFavourite.findMany({
    where: { ownerId: currentUser.memberId },
    orderBy: { position: "asc" },
    select: { teamId: true, personId: true, memberAgentConversationId: true },
  });

  const [circles, people, conversations] = yield* Effect.all(
    [
      db.team.findMany({
        where: {
          id: { in: favourites.flatMap(({ teamId }) => (teamId === null ? [] : [teamId])) },
          ...activeCircleWhere(currentUser),
        },
        select: { id: true, name: true },
      }),
      db.member.findMany({
        where: {
          id: { in: favourites.flatMap(({ personId }) => (personId === null ? [] : [personId])) },
          organizationId: currentUser.orgId,
          deactivated: false,
        },
        select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
      }),
      db.memberAgentConversation.findMany({
        where: {
          id: {
            in: favourites.flatMap(({ memberAgentConversationId }) =>
              memberAgentConversationId === null ? [] : [memberAgentConversationId],
            ),
          },
          deletedAt: null,
          parentId: null,
          OR: [
            { memberId: currentUser.memberId },
            { sharedWithMembers: { some: { memberId: currentUser.memberId } } },
            { sharedWithCircles: { some: { team: activeCircleWhere(currentUser) } } },
          ],
        },
        select: { id: true, title: true },
      }),
    ],
    { concurrency: "unbounded" },
  );

  return {
    circles: labelsInOrder(
      favourites.map(({ teamId }) => teamId),
      HashMap.fromIterable(circles.map(({ id, name }) => [id, name] as const)),
    ),
    people: labelsInOrder(
      favourites.map(({ personId }) => personId),
      HashMap.fromIterable(people.map(({ id, user }) => [id, userDisplayName(user)] as const)),
    ),
    conversations: labelsInOrder(
      favourites.map(({ memberAgentConversationId }) => memberAgentConversationId),
      HashMap.fromIterable(
        conversations.flatMap(({ id, title }) => (title === null ? [] : [[id, title] as const])),
      ),
    ),
  } satisfies MemberFavouriteLabels;
});
