import type { ConvertPerson } from "@reintersect/chat-import";
import type {
  SlackApiError,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import type { SlackRosterTarget } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { classifyDeliveryFailure, Slack } from "@reintersect/effect/services";
import { Array, Effect, HashMap, HashSet, Option } from "effect";

const skipUserGroups = (error: SlackApiError | SlackTokenInvalidError | SlackRateLimitedError) =>
  Effect.logWarning("Slack refused a user group sync", classifyDeliveryFailure(error)).pipe(
    Effect.as(0),
  );

export const syncSlackUserGroups = Effect.fn("connect.chat.roster.slackUserGroups")(
  function* ({ peerId, token }: Pick<SlackRosterTarget, "peerId" | "token">) {
    const db = yield* PrismaService;
    const client = yield* Slack;

    const groups = yield* client.listUserGroups(token);
    const stored = yield* db.connectChatUserGroup.findMany({
      where: { peerId },
      select: { externalGroupId: true, handle: true, displayName: true },
    });

    const known = HashMap.fromIterable(
      Array.map(stored, (row) => [row.externalGroupId, row] as const),
    );
    const listed = HashSet.fromIterable(Array.map(groups, ({ id }) => id));
    const [fresh, existing] = Array.partition(groups, ({ id }) => HashMap.has(known, id));
    const renamed = Array.filter(existing, ({ id, handle, name }) =>
      Option.exists(
        HashMap.get(known, id),
        (row) => row.handle !== handle || row.displayName !== name,
      ),
    );
    const gone = Array.filterMap(stored, ({ externalGroupId }) =>
      Option.liftPredicate(externalGroupId, (id) => !HashSet.has(listed, id)),
    );

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.connectChatUserGroup.createMany({
          data: Array.map(fresh, ({ id, handle, name }) => ({
            peerId,
            externalGroupId: id,
            handle,
            displayName: name,
          })),
          skipDuplicates: true,
        });
        yield* Effect.forEach(renamed, ({ id, handle, name }) =>
          Effect.zipRight(
            db.connectChatUserGroup.updateMany({
              where: { peerId, externalGroupId: id },
              data: { handle, displayName: name },
            }),
            db.actor.updateMany({
              where: { sourcePeerId: peerId, externalUserId: id },
              data: { displayName: handle },
            }),
          ),
        );
        yield* db.connectChatUserGroup.deleteMany({
          where: { peerId, externalGroupId: { in: [...gone] } },
        });
      }),
    );
    yield* Effect.annotateCurrentSpan({
      "connect.roster.user_groups": groups.length,
      "connect.roster.user_groups.added": fresh.length,
      "connect.roster.user_groups.renamed": renamed.length,
      "connect.roster.user_groups.removed": gone.length,
    });

    return groups.length;
  },
  Effect.catchTags({
    SlackApiError: skipUserGroups,
    SlackRateLimitedError: skipUserGroups,
    SlackTokenInvalidError: skipUserGroups,
  }),
);

export interface MentionedUserGroupsOptions {
  readonly chatPeerId: string;
  readonly externalGroupIds: ReadonlyArray<string>;
}

export const mentionedUserGroups = Effect.fn("connect.slack.mentionedUserGroups")(function* ({
  chatPeerId,
  externalGroupIds,
}: MentionedUserGroupsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(externalGroupIds)) return new Map<string, ConvertPerson>();

  const groups = yield* db.connectChatUserGroup.findMany({
    where: { peerId: chatPeerId, externalGroupId: { in: [...externalGroupIds] } },
    select: {
      id: true,
      externalGroupId: true,
      handle: true,
      actorId: true,
      peer: { select: { displayName: true } },
    },
  });
  const linked = yield* Effect.forEach(groups, (group) =>
    Option.match(Option.fromNullable(group.actorId), {
      onSome: Effect.succeed,
      onNone: () =>
        db.$transaction(
          Effect.gen(function* () {
            const actor = yield* db.actor.upsert({
              where: {
                sourcePeerId_externalUserId: {
                  sourcePeerId: chatPeerId,
                  externalUserId: group.externalGroupId,
                },
              },
              create: {
                kind: "external",
                sourcePeerId: chatPeerId,
                externalUserId: group.externalGroupId,
                displayName: group.handle,
                externalWorkspaceName: group.peer.displayName,
              },
              update: {},
              select: { id: true },
            });

            yield* db.connectChatUserGroup.updateMany({
              where: { id: group.id },
              data: { actorId: actor.id },
            });

            return actor.id;
          }),
        ),
    }).pipe(
      Effect.map(
        (actorId) =>
          [
            group.externalGroupId,
            { memberId: actorId, displayName: group.handle } satisfies ConvertPerson,
          ] as const,
      ),
    ),
  );

  return new Map<string, ConvertPerson>(linked);
});
