import type { SlackConversation, SlackUser } from "@reintersect/effect/services";
import type { TransformTarget } from "#exports/transformImage";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SlackApiError,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { PosthogTest, S3Test, S3TestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  Cause,
  ConfigProvider,
  Context,
  Effect,
  Layer,
  Option,
  Redacted,
  Ref,
  Stream,
} from "effect";
import { SlackImportSnapshot } from "#jobs/slackImportSnapshot";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { SlackImportSchedulingRecorder, SlackImportSchedulingTest } from "#slackImport/scheduling";

const IMPORT_ID = "slack-import-snapshot";
const TOKEN = "xoxp-snapshot";

type SlackService = Parameters<typeof Slack.make>[0];

const conversation = (
  fields: Partial<SlackConversation> & Pick<SlackConversation, "id" | "name">,
): SlackConversation => ({
  isPrivate: false,
  isArchived: false,
  isGeneral: false,
  isMember: true,
  memberCount: Option.some(3),
  topic: "",
  purpose: "",
  createdAt: Option.none(),
  ...fields,
});

const user = (fields: Partial<SlackUser> & Pick<SlackUser, "id">): SlackUser => ({
  name: fields.id.toLowerCase(),
  realName: "",
  displayName: "",
  title: "",
  email: Option.none(),
  avatarUrl: Option.none(),
  isBot: false,
  isDeleted: false,
  isAdmin: false,
  isRestricted: false,
  isUltraRestricted: false,
  tz: Option.none(),
  ...fields,
});

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const PNG = { contentType: "image/png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) };

class ScheduledTransforms extends Context.Tag("test/ScheduledTransforms")<
  ScheduledTransforms,
  Ref.Ref<ReadonlyArray<{ readonly target: TransformTarget; readonly imageKey?: string }>>
>() {}

const transformsLayer = Layer.effect(
  ImageTransformScheduler,
  Effect.gen(function* () {
    const scheduled = yield* ScheduledTransforms;

    return {
      scheduleTransform: (target: TransformTarget, imageKey?: string) =>
        Ref.update(scheduled, Array.append({ target, imageKey })),
    };
  }),
).pipe(
  Layer.provideMerge(
    Layer.effect(
      ScheduledTransforms,
      Ref.make<ReadonlyArray<{ readonly target: TransformTarget; readonly imageKey?: string }>>([]),
    ),
  ),
);

const slackService = (overrides: Partial<SlackService>) =>
  Slack.make({
    authorizeUrl: () => "",
    exchangeCode: unexpected,
    revokeToken: unexpected,
    teamInfo: unexpected,
    listConversations: () => Stream.dieMessage("Unexpected Slack call"),
    listConversationMembers: unexpected,
    listUsers: () => Stream.dieMessage("Unexpected Slack call"),
    listEmoji: () =>
      Effect.succeed({
        shipit: "https://emoji.slack-edge.com/T1/shipit/1.png",
        parrot: "alias:shipit",
      }),
    listBookmarks: unexpected,
    listPins: unexpected,
    postMessage: unexpected,
    downloadPrivateFile: unexpected,
    downloadImage: unexpected,
    ...overrides,
  });

const slackLayer = (overrides: Partial<SlackService>) =>
  Layer.succeed(Slack, slackService(overrides));

const WORKSPACE_USERS = [
  user({ id: "U1", displayName: "Ada", email: Option.some("Ada@Acme.test") }),
  user({ id: "U2", realName: "Grace Hopper", email: Option.some("grace@acme.test") }),
  user({ id: "B1", isBot: true }),
  user({ id: "B2", isBot: true, realName: "GitHub" }),
  user({ id: "USLACKBOT" }),
];

const workspaceOverrides: Partial<SlackService> = {
  teamInfo: (token) =>
    Redacted.value(token) === TOKEN
      ? Effect.succeed({
          id: "T1",
          name: "Acme",
          domain: "acme",
          emailDomain: Option.some("Acme.test,acme.dev"),
          iconUrl: Option.some("https://avatars.slack-edge.com/acme.png"),
        })
      : Effect.dieMessage("Wrong token"),
  listConversations: () =>
    Stream.fromIterable([
      conversation({ id: "C1", name: "general", isGeneral: true }),
      conversation({ id: "C2", name: "incident-db", topic: "Database incidents" }),
      conversation({ id: "C3", name: "old", isArchived: true, memberCount: Option.none() }),
      conversation({ id: "C4", name: "hidden", memberCount: Option.none() }),
    ]),
  listConversationMembers: ({ channelId }) =>
    channelId === "C4"
      ? Effect.fail(
          new SlackApiError({
            operation: "conversationsMembers",
            cause: new SlackPlatformCause({ code: "channel_not_found" }),
          }),
        )
      : Effect.succeed([`U-${channelId}`, "U2"]),
  listUsers: () => Stream.fromIterable(WORKSPACE_USERS),
  downloadImage: ({ url }) =>
    url === "https://avatars.slack-edge.com/acme.png"
      ? Effect.succeed(PNG)
      : Effect.dieMessage("Unexpected image download"),
};

const workspaceSlack = slackLayer(workspaceOverrides);

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = (slack: Layer.Layer<Slack>) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    EncryptionLayer,
    SlackImportSchedulingTest,
    S3TestLayer,
    transformsLayer,
    slack,
  );

interface SnapshotCounts {
  readonly channelCount: number;
  readonly personCount: number;
}

class CountsBeforeUsers extends Context.Tag("test/CountsBeforeUsers")<
  CountsBeforeUsers,
  Ref.Ref<Option.Option<SnapshotCounts>>
>() {}

const countsBeforeUsersSlack = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const seen = yield* CountsBeforeUsers;

    return slackService({
      ...workspaceOverrides,
      listUsers: () =>
        Stream.unwrap(
          db.slackImport
            .findUniqueOrThrow({
              where: { id: IMPORT_ID },
              select: { channelCount: true, personCount: true },
            })
            .pipe(
              Effect.tap((counts) => Ref.set(seen, Option.some(counts))),
              Effect.as(Stream.fromIterable(WORKSPACE_USERS)),
              Effect.orDie,
            ),
        ),
    });
  }),
);

const progressiveTestLayer = Layer.mergeAll(
  EncryptionLayer,
  SlackImportSchedulingTest,
  S3TestLayer,
  transformsLayer,
  countsBeforeUsersSlack,
).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      Layer.effect(CountsBeforeUsers, Ref.make(Option.none<SnapshotCounts>())),
    ),
  ),
);

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const tokenEnvelope = yield* encryption.encryptSlackImportToken({
    importId: IMPORT_ID,
    token: Redacted.make(TOKEN),
  });

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      source: "oauth",
      slackTeamId: "T1",
      snapshotStatus: "queued",
      private: { create: { tokenEnvelope } },
    },
  });
});

const clearWorkspaceLogo = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.update({ where: { id: REINTERSECT_ORG_ID }, data: { logo: null } });
});

const runSnapshot = SlackImportSnapshot.run({ importId: IMPORT_ID }, Option.none());

describe("SlackImportSnapshot", () => {
  it.effect("stores the workspace snapshot and queues the circle proposal", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;
      const transforms = yield* ScheduledTransforms;

      yield* clearWorkspaceLogo;
      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const channels = yield* db.slackImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { slackChannelId: "asc" },
      });
      const people = yield* db.slackImportPerson.findMany({
        where: { importId: IMPORT_ID },
        include: { contact: true },
        orderBy: { slackUserId: "asc" },
      });

      expect(imported).toMatchObject({
        slackTeamName: "Acme",
        slackTeamDomain: "acme",
        slackEmailDomain: "acme.test",
        slackTeamIconUrl: "https://avatars.slack-edge.com/acme.png",
        snapshotStatus: "completed",
        proposalStatus: "queued",
        channelCount: 4,
        personCount: 2,
        customEmojiCount: 2,
      });
      expect(
        Array.map(channels, ({ slackChannelId, memberSlackIds, memberCount }) => ({
          slackChannelId,
          memberSlackIds,
          memberCount,
        })),
      ).toEqual([
        { slackChannelId: "C1", memberSlackIds: ["U-C1", "U2"], memberCount: 3 },
        { slackChannelId: "C2", memberSlackIds: ["U-C2", "U2"], memberCount: 3 },
        { slackChannelId: "C3", memberSlackIds: [], memberCount: null },
        { slackChannelId: "C4", memberSlackIds: [], memberCount: null },
      ]);
      expect(channels[0]?.isGeneral).toBe(true);
      expect(channels[1]?.topic).toBe("Database incidents");
      expect(
        Array.map(people, ({ slackUserId, displayName, inviteDecision, contact }) => ({
          slackUserId,
          displayName,
          inviteDecision,
          email: contact?.email ?? null,
        })),
      ).toEqual([
        { slackUserId: "B1", displayName: "b1", inviteDecision: "excluded", email: null },
        { slackUserId: "B2", displayName: "GitHub", inviteDecision: "excluded", email: null },
        { slackUserId: "U1", displayName: "Ada", inviteDecision: "invite", email: "ada@acme.test" },
        {
          slackUserId: "U2",
          displayName: "Grace Hopper",
          inviteDecision: "invite",
          email: "grace@acme.test",
        },
        {
          slackUserId: "USLACKBOT",
          displayName: "uslackbot",
          inviteDecision: "excluded",
          email: null,
        },
      ]);
      expect(imported.detectedIntegrations).toEqual([
        { slug: "github", name: "GitHub", source: "bot" },
      ]);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "avatars", importId: IMPORT_ID },
        { job: "proposal", importId: IMPORT_ID, request: 0 },
      ]);

      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
        select: { logo: true },
      });

      expect(organization.logo).toMatch(new RegExp(`^orgProfiles/${REINTERSECT_ORG_ID}/.+\\.png$`));
      expect(imported.logoAppliedAt).toBeInstanceOf(Date);
      expect(yield* Ref.get(transforms)).toEqual([
        { target: { _tag: "org", id: REINTERSECT_ORG_ID }, imageKey: organization.logo },
      ]);

      yield* runSnapshot;

      expect(yield* Ref.get(recorder)).toHaveLength(2);
    }).pipe(Effect.provide(testLayer(workspaceSlack))),
  );

  it.effect("publishes the channel count before reading people", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const seen = yield* CountsBeforeUsers;

      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(yield* Ref.get(seen)).toEqual(Option.some({ channelCount: 4, personCount: 0 }));
      expect(imported).toMatchObject({ channelCount: 4, personCount: 2 });
    }).pipe(Effect.provide(progressiveTestLayer)),
  );

  it.effect("keeps a workspace logo that is already set", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      yield* db.organization.update({
        where: { id: REINTERSECT_ORG_ID },
        data: { logo: "orgProfiles/existing.png" },
      });
      yield* seedImport;
      yield* runSnapshot;

      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
        select: { logo: true },
      });
      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(organization.logo).toBe("orgProfiles/existing.png");
      expect(imported).toMatchObject({ logoAppliedAt: null, snapshotStatus: "completed" });
      expect(yield* s3.getUploadedFiles).toEqual([]);
    }).pipe(Effect.provide(testLayer(workspaceSlack))),
  );

  it.effect("finishes the snapshot when the Slack icon cannot be downloaded", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* clearWorkspaceLogo;
      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ logoAppliedAt: null, snapshotStatus: "completed" });
    }).pipe(
      Effect.provide(
        testLayer(
          slackLayer({
            ...workspaceOverrides,
            downloadImage: () =>
              Effect.fail(
                new SlackApiError({
                  operation: "imageDownload",
                  cause: new SlackPlatformCause({ code: "file_not_found" }),
                }),
              ),
          }),
        ),
      ),
    ),
  );

  it.effect("fails the import when Slack revoked the token", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;
      const posthog = yield* PosthogTest;

      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_failed",
      );

      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "slackAuthRevoked",
        snapshotStatus: "failed",
      });
      expect(events.map(({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, stage: "snapshot", reason: "slack_auth_revoked" },
      ]);
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(
      Effect.provide(
        testLayer(
          slackLayer({
            teamInfo: () =>
              Effect.fail(
                new SlackTokenInvalidError({ operation: "teamInfo", code: "token_revoked" }),
              ),
          }),
        ),
      ),
    ),
  );

  it.effect("records the failure code when the job runs out of attempts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* SlackImportSnapshot.onFinalFailure?.(
        { importId: IMPORT_ID },
        Cause.fail(new SlackRateLimitedError({ operation: "usersList", retryAfterMs: 600_000 })),
      ) ?? Effect.void;

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "slackRateLimited",
        snapshotStatus: "failed",
      });
    }).pipe(Effect.provide(testLayer(slackLayer({})))),
  );
});
