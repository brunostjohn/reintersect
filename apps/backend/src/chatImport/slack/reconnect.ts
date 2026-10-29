import type { Paid } from "#middleware/paid/definition";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { connectEnabled } from "#connect/flag";
import { createHostConnection } from "#connect/peers";
import { DbError } from "#errors/index";
import { StoryScheduler } from "#mutations/server/stories/scheduler";

export interface ReconnectImportedCirclesOptions {
  readonly paid: Paid;
  readonly importId: string;
}

export const reconnectImportedCircles = Effect.fn("chatImport.slack.reconnectImportedCircles")(
  function* ({ paid, importId }: ReconnectImportedCirclesOptions) {
    const db = yield* PrismaService;
    const stories = yield* StoryScheduler;

    const groups = yield* db.chatImportGroup
      .findMany({
        where: {
          importId,
          confirmed: true,
          team: { is: { connectPeer: { is: null } } },
          channels: { some: { reconnectAfterImport: true } },
        },
        distinct: ["teamId"],
        select: { teamId: true },
      })
      .pipe(
        Effect.mapError(() => new DbError({ message: "Failed to load the circles to reconnect" })),
      );
    const teamIds = Array.filterMap(groups, ({ teamId }) => Option.fromNullable(teamId));

    yield* Effect.annotateCurrentSpan({
      "slack_import.id": importId,
      "slack_import.reconnect_circles": teamIds.length,
    });

    if (Array.isEmptyReadonlyArray(teamIds)) return 0;

    const enabled = yield* connectEnabled({ org: paid.org, user: paid.user });

    if (!enabled) return 0;

    const created = yield* Effect.forEach(teamIds, (teamId) =>
      db
        .$transaction(
          db.team.update({ where: { id: teamId }, data: { external: true } }).pipe(
            Effect.mapError(
              () => new DbError({ message: "Failed to make the imported circle external" }),
            ),
            Effect.andThen(createHostConnection({ paid, teamId, backfill: "all" })),
          ),
        )
        .pipe(
          Effect.as(true),
          Effect.catchTags({
            ConnectAlreadyConnectedError: () =>
              Effect.logWarning("Skipping an imported circle that is already connected", {
                teamId,
              }).pipe(Effect.as(false)),
            ConnectCircleNotExternalError: (error) => Effect.die(error),
          }),
          Effect.tap((reconnected) =>
            stories
              .requestRegate({ organizationId: paid.org.id, scope: { _tag: "circle", teamId } })
              .pipe(Effect.when(() => reconnected)),
          ),
        ),
    );

    return Array.filter(created, Boolean).length;
  },
);
