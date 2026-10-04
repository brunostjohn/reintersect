import { PrismaService } from "@reintersect/database";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { loadImportForAdmin } from "#chatImport/access";
import { DbError } from "#errors/index";
import { reconnectImportedCircles } from "./reconnect";

const dbFailure = (message: string) => () => new DbError({ message });

export interface ConfirmSlackImportPartnersOptions {
  readonly importId: string;
  readonly connectChannelIds: ReadonlyArray<string>;
}

export const confirmSlackImportPartners = Effect.fn("chatImport.slack.confirmPartners")(function* ({
  importId,
  connectChannelIds,
}: ConfirmSlackImportPartnersOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { paid, chatImport } = yield* loadImportForAdmin(importId);

  if (chatImport.status !== "active") {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  if (chatImport.provider !== "slack") {
    return yield* new ChatImportStateError({ expected: "slack" });
  }

  if (chatImport.circlesConfirmedAt === null) {
    return yield* new ChatImportStateError({ expected: "partners" });
  }

  const groups = yield* db.chatImportGroup
    .findMany({
      where: { importId, confirmed: true, createSlug: { not: null } },
      select: {
        teamId: true,
        channels: { select: { id: true, sharedWithTeamIds: true, reconnectAfterImport: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the imported circles")));
  const offered = Array.filterMap(groups, ({ teamId, channels }) =>
    pipe(
      Array.head(channels),
      Option.filter(() => channels.length === 1),
      Option.filter(({ sharedWithTeamIds }) => sharedWithTeamIds.length > 0),
      Option.map((channel) => ({ ...channel, teamId })),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.partner_channels_offered": offered.length,
  });

  if (chatImport.wizardStep !== "partners") {
    return {
      connected: Array.filter(offered, ({ reconnectAfterImport }) => reconnectAfterImport).length,
    };
  }

  const chosen = HashSet.fromIterable(connectChannelIds);
  const [declined, connecting] = Array.partition(offered, ({ id }) => HashSet.has(chosen, id));

  if (Array.some(connecting, ({ teamId }) => teamId === null)) {
    return yield* new ChatImportStateError({ expected: "circlesCreated" });
  }

  yield* db
    .$transaction(
      Effect.gen(function* () {
        yield* db.chatImportChannel.updateMany({
          where: { importId, id: { in: Array.map(connecting, ({ id }) => id) } },
          data: { reconnectAfterImport: true },
        });
        yield* db.chatImportChannel.updateMany({
          where: { importId, id: { in: Array.map(declined, ({ id }) => id) } },
          data: { reconnectAfterImport: false },
        });
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to save the Slack partner choices")));

  yield* reconnectImportedCircles({ paid, importId });

  const { count: advanced } = yield* db.chatImport
    .updateMany({ where: { id: importId, wizardStep: "partners" }, data: { wizardStep: "people" } })
    .pipe(Effect.mapError(dbFailure("Failed to record the Slack partner choices")));

  yield* analytics
    .sessionFromAuth(paid)
    .capture("import_partners_confirmed", {
      import_id: importId,
      provider: "slack",
      offered: offered.length,
      connected: connecting.length,
    })
    .pipe(Effect.when(() => advanced > 0));

  return { connected: connecting.length };
});
