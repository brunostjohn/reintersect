import type { SlackTeamInfo } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SlackApiError,
  SlackPlatformCause,
  SlackRateLimitedError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Layer, Option, Order, Redacted, Ref } from "effect";
import { recordSharedTeams } from "#chatImport/slack/sharedTeams";

const IMPORT_ID = "chat-import-shared-teams";

const TOKEN = "xoxp-shared-teams";

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), EncryptionLayer);

const TEAM_NAMES: Record<string, string> = { TALPHA: "Alpha Ltd", TBETA: "Beta Inc" };

const team = (id: string, name: string): SlackTeamInfo => ({
  id,
  name,
  domain: id.toLowerCase(),
  emailDomain: Option.none(),
  iconUrl: Option.some(`https://avatars.slack-edge.com/${id}.png`),
});

const seedImport = (withToken: boolean) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const encryption = yield* AgentEnvironmentEncryption;

    const tokenEnvelope = yield* encryption.encryptChatImportToken({
      importId: IMPORT_ID,
      token: Redacted.make(TOKEN),
    });

    yield* db.chatImport.create({
      data: {
        id: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        source: withToken ? "oauth" : "export",
        ...(withToken ? { private: { create: { tokenEnvelope } } } : {}),
      },
    });
  });

const storedTeams = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.chatImportSharedTeam.findMany({
    where: { importId: IMPORT_ID },
    orderBy: { sourceWorkspaceId: "asc" },
    select: { sourceWorkspaceId: true, name: true, iconUrl: true },
  });
});

const slackAnswering = (
  lookups: Ref.Ref<ReadonlyArray<string>>,
  answer: (teamId: string) => ReturnType<Slack["teamInfo"]>,
) =>
  Slack.make({
    ...makeSlackStub(),
    teamInfo: (token, teamId) =>
      Redacted.value(token) === TOKEN
        ? Ref.update(lookups, Array.append(teamId ?? "")).pipe(
            Effect.zipRight(answer(teamId ?? "")),
          )
        : Effect.dieMessage("Wrong token"),
  });

describe("recordSharedTeams", () => {
  it.effect("names each shared workspace once and retries only the ones Slack could not name", () =>
    Effect.gen(function* () {
      const lookups = yield* Ref.make<ReadonlyArray<string>>([]);
      const failing = yield* Ref.make(true);

      const slack = slackAnswering(lookups, (teamId) =>
        Ref.get(failing).pipe(
          Effect.flatMap((fails) =>
            teamId === "TBETA" && fails
              ? Effect.fail(
                  new SlackApiError({
                    operation: "teamInfo",
                    cause: new SlackPlatformCause({ code: "team_not_found" }),
                  }),
                )
              : Effect.succeed(team(teamId, TEAM_NAMES[teamId] ?? teamId)),
          ),
        ),
      );

      yield* seedImport(true);

      const recorded = yield* recordSharedTeams({
        importId: IMPORT_ID,
        teamIds: ["TBETA", "TALPHA", "TBETA"],
      }).pipe(Effect.provideService(Slack, slack));
      const first = yield* storedTeams;

      yield* Ref.set(failing, false);
      yield* recordSharedTeams({ importId: IMPORT_ID, teamIds: ["TALPHA", "TBETA"] }).pipe(
        Effect.provideService(Slack, slack),
      );

      expect(recorded).toBe(2);
      expect(first).toEqual([
        {
          sourceWorkspaceId: "TALPHA",
          name: "Alpha Ltd",
          iconUrl: "https://avatars.slack-edge.com/TALPHA.png",
        },
        { sourceWorkspaceId: "TBETA", name: null, iconUrl: null },
      ]);
      expect(yield* storedTeams).toEqual([
        first[0],
        {
          sourceWorkspaceId: "TBETA",
          name: "Beta Inc",
          iconUrl: "https://avatars.slack-edge.com/TBETA.png",
        },
      ]);
      expect(Array.sort(yield* Ref.get(lookups), Order.string)).toEqual([
        "TALPHA",
        "TBETA",
        "TBETA",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "stores the workspaces unnamed without calling Slack when the import has no token",
    () =>
      Effect.gen(function* () {
        const lookups = yield* Ref.make<ReadonlyArray<string>>([]);

        yield* seedImport(false);
        yield* recordSharedTeams({ importId: IMPORT_ID, teamIds: ["TALPHA"] }).pipe(
          Effect.provideService(
            Slack,
            slackAnswering(lookups, () => Effect.dieMessage("Slack must not be called")),
          ),
        );

        expect(yield* storedTeams).toEqual([
          { sourceWorkspaceId: "TALPHA", name: null, iconUrl: null },
        ]);
        expect(yield* Ref.get(lookups)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a workspace unnamed when Slack stays rate limited or answers for another", () =>
    Effect.gen(function* () {
      const lookups = yield* Ref.make<ReadonlyArray<string>>([]);

      yield* seedImport(true);
      yield* recordSharedTeams({ importId: IMPORT_ID, teamIds: ["TALPHA", "TBETA"] }).pipe(
        Effect.provideService(
          Slack,
          slackAnswering(lookups, (teamId) =>
            teamId === "TALPHA"
              ? Effect.fail(new SlackRateLimitedError({ operation: "teamInfo", retryAfterMs: 1 }))
              : Effect.succeed(team("THOME", "Home Workspace")),
          ),
        ),
      );

      expect(yield* storedTeams).toEqual([
        { sourceWorkspaceId: "TALPHA", name: null, iconUrl: null },
        { sourceWorkspaceId: "TBETA", name: null, iconUrl: null },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("writes nothing for a part without shared channels", () =>
    Effect.gen(function* () {
      yield* seedImport(false);

      const recorded = yield* recordSharedTeams({ importId: IMPORT_ID, teamIds: [] }).pipe(
        Effect.provideService(Slack, Slack.make(makeSlackStub())),
      );

      expect(recorded).toBe(0);
      expect(yield* storedTeams).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
