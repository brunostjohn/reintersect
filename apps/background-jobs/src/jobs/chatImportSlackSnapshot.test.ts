import type {
  SlackConversation,
  SlackMessageSearch,
  SlackSearchMatch,
  SlackTeamInfo,
  SlackUser,
} from "@reintersect/effect/services";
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
import { makeSlackStub, PosthogTest, S3Test, S3TestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  Cause,
  ConfigProvider,
  Context,
  Deferred,
  Effect,
  Layer,
  Option,
  Redacted,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { historyModeLayer } from "#chatImport/chatMode";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportSlackSnapshot } from "#jobs/chatImportSlackSnapshot";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";

const IMPORT_ID = "slack-import-snapshot";
const TOKEN = "xoxp-snapshot";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");

const WINDOW_START = new Date("2026-06-26T12:00:00.000Z");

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
  sharedTeamIds: [],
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

const searchMatch = (
  ts: string,
  channelId: string,
  author: Partial<Pick<SlackSearchMatch, "userId" | "username" | "botId">>,
): SlackSearchMatch => ({
  ts,
  channelId: Option.some(channelId),
  userId: Option.none(),
  username: Option.none(),
  botId: Option.none(),
  subtype: Option.none(),
  ...author,
});

const searchPage = (matches: ReadonlyArray<SlackSearchMatch>) =>
  Effect.succeed<SlackMessageSearch>({
    total: matches.length,
    newestTs: Option.map(Array.head(matches), ({ ts }) => ts),
    matches,
    nextCursor: Option.none(),
  });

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
    ...makeSlackStub(),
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
    searchMessages: () => searchPage([]),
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

const ACME_TEAM: SlackTeamInfo = {
  id: "T1",
  name: "Acme",
  domain: "acme",
  emailDomain: Option.some("Acme.test,acme.dev"),
  iconUrl: Option.some("https://avatars.slack-edge.com/acme.png"),
};

const PARTNER_TEAM: SlackTeamInfo = {
  id: "TPARTNER",
  name: "Partner Co",
  domain: "partner",
  emailDomain: Option.none(),
  iconUrl: Option.some("https://avatars.slack-edge.com/partner.png"),
};

const workspaceOverrides: Partial<SlackService> = {
  teamInfo: (token) =>
    Redacted.value(token) === TOKEN ? Effect.succeed(ACME_TEAM) : Effect.dieMessage("Wrong token"),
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
  searchMessages: ({ query }) =>
    query === "after:2026-06-24"
      ? searchPage([
          searchMatch("1790000000.000100", "C2", { userId: Option.some("U1") }),
          searchMatch("1789990000.000100", "C2", {
            userId: Option.some("B2"),
            username: Option.some("GitHub"),
          }),
        ])
      : Effect.dieMessage(`Unexpected search ${query}`),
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

const testLayer = <ROut>(slack: Layer.Layer<ROut>) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    historyModeLayer("archive"),
    EncryptionLayer,
    ChatImportSchedulingTest,
    S3TestLayer,
    transformsLayer,
    slack,
  );

class PeopleRequested extends Context.Tag("test/PeopleRequested")<
  PeopleRequested,
  Deferred.Deferred<void>
>() {}

const parallelPeopleSlack = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const peopleRequested = yield* PeopleRequested;

    return slackService({
      ...workspaceOverrides,
      listConversationMembers: ({ channelId }) =>
        Deferred.await(peopleRequested).pipe(Effect.as([`U-${channelId}`, "U2"])),
      listUsers: () =>
        Stream.unwrap(
          Deferred.succeed(peopleRequested, undefined).pipe(
            Effect.as(Stream.fromIterable(WORKSPACE_USERS)),
          ),
        ),
    });
  }),
).pipe(Layer.provideMerge(Layer.effect(PeopleRequested, Deferred.make<void>())));

class MemberAttempts extends Context.Tag("test/MemberAttempts")<
  MemberAttempts,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const rateLimitedMembersSlack = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const attempts = yield* MemberAttempts;

    return slackService({
      ...workspaceOverrides,
      listConversationMembers: ({ channelId }) =>
        Ref.updateAndGet(attempts, Array.append(channelId)).pipe(
          Effect.flatMap((made) => {
            const tries = Array.filter(made, (id) => id === channelId).length;
            const limited = channelId === "C4" || (channelId === "C2" && tries <= 2);

            return limited
              ? Effect.fail(
                  new SlackRateLimitedError({
                    operation: "conversationsMembers",
                    retryAfterMs: 5000,
                  }),
                )
              : Effect.succeed([`U-${channelId}`, "U2"]);
          }),
        ),
    });
  }),
).pipe(Layer.provideMerge(Layer.effect(MemberAttempts, Ref.make<ReadonlyArray<string>>([]))));

interface SweepInFlight {
  readonly searches: Ref.Ref<number>;
  readonly probing: Deferred.Deferred<void>;
  readonly interrupted: Deferred.Deferred<void>;
}

class SweepInFlightTag extends Context.Tag("test/SweepInFlight")<
  SweepInFlightTag,
  SweepInFlight
>() {}

const revokedDuringMembersSlack = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const sweep = yield* SweepInFlightTag;

    return slackService({
      ...workspaceOverrides,
      listConversationMembers: () =>
        Deferred.await(sweep.probing).pipe(
          Effect.zipRight(
            Effect.fail(
              new SlackTokenInvalidError({
                operation: "conversationsMembers",
                code: "token_revoked",
              }),
            ),
          ),
        ),
      searchMessages: () =>
        Ref.updateAndGet(sweep.searches, (made) => made + 1).pipe(
          Effect.flatMap((made) =>
            made === 1
              ? Effect.succeed<SlackMessageSearch>({
                  total: 400,
                  newestTs: Option.some("1790000000.000100"),
                  matches: [searchMatch("1790000000.000100", "C2", { userId: Option.some("U1") })],
                  nextCursor: Option.some("p2"),
                })
              : Deferred.succeed(sweep.probing, undefined).pipe(
                  Effect.zipRight(Effect.never),
                  Effect.onInterrupt(() => Deferred.succeed(sweep.interrupted, undefined)),
                ),
          ),
        ),
    });
  }),
).pipe(
  Layer.provideMerge(
    Layer.effect(
      SweepInFlightTag,
      Effect.all({
        searches: Ref.make(0),
        probing: Deferred.make<void>(),
        interrupted: Deferred.make<void>(),
      }),
    ),
  ),
);

const ticking = TestClock.adjust("1 second").pipe(
  Effect.zipRight(Effect.yieldNow()),
  Effect.forever,
);

const seedImportWith = Effect.fn("test.seedSnapshotImport")(function* (tokenScopes: string) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  yield* TestClock.setTime(NOW);

  const tokenEnvelope = yield* encryption.encryptChatImportToken({
    importId: IMPORT_ID,
    token: Redacted.make(TOKEN),
  });

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      sourceWorkspaceId: "T1",
      snapshotStatus: "queued",
      private: { create: { tokenEnvelope, tokenScopes } },
    },
  });
});

const seedImport = seedImportWith("channels:read,users:read,search:read");

const clearWorkspaceLogo = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.organization.update({ where: { id: REINTERSECT_ORG_ID }, data: { logo: null } });
});

const runSnapshot = ChatImportSlackSnapshot.run({ importId: IMPORT_ID }, Option.none());

describe("ChatImportSlackSnapshot", () => {
  it.effect("stores the workspace snapshot and queues the circle proposal", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;
      const transforms = yield* ScheduledTransforms;

      yield* clearWorkspaceLogo;
      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
      });
      const people = yield* db.chatImportPerson.findMany({
        where: { importId: IMPORT_ID },
        include: { contact: true },
        orderBy: { sourceUserId: "asc" },
      });

      expect(imported).toMatchObject({
        sourceWorkspaceName: "Acme",
        sourceWorkspaceDomain: "acme",
        sourceEmailDomain: "acme.test",
        sourceWorkspaceIconUrl: "https://avatars.slack-edge.com/acme.png",
        snapshotStatus: "completed",
        proposalStatus: "queued",
        channelCount: 4,
        personCount: 2,
        customEmojiCount: 2,
      });
      expect(
        Array.map(
          channels,
          ({ sourceChannelId, memberSourceIds, memberCount, membersUnknown }) => ({
            sourceChannelId,
            memberSourceIds,
            memberCount,
            membersUnknown,
          }),
        ),
      ).toEqual([
        {
          sourceChannelId: "C1",
          memberSourceIds: ["U-C1", "U2"],
          memberCount: 3,
          membersUnknown: false,
        },
        {
          sourceChannelId: "C2",
          memberSourceIds: ["U-C2", "U2"],
          memberCount: 3,
          membersUnknown: false,
        },
        { sourceChannelId: "C3", memberSourceIds: [], memberCount: null, membersUnknown: true },
        { sourceChannelId: "C4", memberSourceIds: [], memberCount: null, membersUnknown: true },
      ]);
      expect(imported.activitySweptAt).toBeInstanceOf(Date);
      expect(channels[1]).toMatchObject({
        recentMessageCount: 2,
        sampledMessageCount: 2,
        botMessageCount: 1,
        humanAuthorCount: 1,
        botNames: ["GitHub"],
        activityCoveredSince: WINDOW_START,
      });
      expect(channels[0]).toMatchObject({
        recentMessageCount: 0,
        sampledMessageCount: 0,
        activityCoveredSince: WINDOW_START,
      });
      expect(channels[0]?.isGeneral).toBe(true);
      expect(channels[1]?.topic).toBe("Database incidents");
      expect(
        Array.map(people, ({ sourceUserId, displayName, inviteDecision, contact }) => ({
          sourceUserId,
          displayName,
          inviteDecision,
          email: contact?.email ?? null,
        })),
      ).toEqual([
        { sourceUserId: "B1", displayName: "b1", inviteDecision: "excluded", email: null },
        { sourceUserId: "B2", displayName: "GitHub", inviteDecision: "excluded", email: null },
        {
          sourceUserId: "U1",
          displayName: "Ada",
          inviteDecision: "invite",
          email: "ada@acme.test",
        },
        {
          sourceUserId: "U2",
          displayName: "Grace Hopper",
          inviteDecision: "invite",
          email: "grace@acme.test",
        },
        {
          sourceUserId: "USLACKBOT",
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
        {
          job: "memberSuggestions",
          importId: IMPORT_ID,
          run: expect.stringMatching(/^snapshot-\d+$/),
        },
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

      expect(yield* Ref.get(recorder)).toHaveLength(3);
    }).pipe(Effect.provide(testLayer(workspaceSlack))),
  );

  it.effect("marks Slack Connect channels shared, turns Connect on and names the partners", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* runSnapshot;

      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
        select: { sourceChannelId: true, sharedWithTeamIds: true, reconnectAfterImport: true },
      });
      const partners = yield* db.chatImportSharedTeam.findMany({
        where: { importId: IMPORT_ID },
        select: { sourceWorkspaceId: true, name: true, iconUrl: true },
      });

      expect(channels).toEqual([
        { sourceChannelId: "C1", sharedWithTeamIds: [], reconnectAfterImport: false },
        { sourceChannelId: "C2", sharedWithTeamIds: [], reconnectAfterImport: false },
        { sourceChannelId: "C5", sharedWithTeamIds: ["TPARTNER"], reconnectAfterImport: true },
      ]);
      expect(partners).toEqual([
        {
          sourceWorkspaceId: "TPARTNER",
          name: "Partner Co",
          iconUrl: "https://avatars.slack-edge.com/partner.png",
        },
      ]);
    }).pipe(
      Effect.provide(
        testLayer(
          slackLayer({
            ...workspaceOverrides,
            teamInfo: (_, teamId) =>
              Effect.succeed(teamId === "TPARTNER" ? PARTNER_TEAM : ACME_TEAM),
            listConversations: () =>
              Stream.fromIterable([
                conversation({ id: "C1", name: "general", isGeneral: true }),
                conversation({ id: "C2", name: "incident-db", topic: "Database incidents" }),
                conversation({ id: "C5", name: "ext-partner", sharedTeamIds: ["T1", "TPARTNER"] }),
              ]),
          }),
        ),
      ),
    ),
  );

  it.effect("reads people while channel members are still loading", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        snapshotStatus: "completed",
        channelCount: 4,
        personCount: 2,
      });
    }).pipe(Effect.provide(testLayer(parallelPeopleSlack))),
  );

  it.effect("retries rate limited member lists and marks the ones that never answer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const attempts = yield* MemberAttempts;

      yield* seedImport;
      yield* runSnapshot.pipe(Effect.raceFirst(ticking));

      const channels = yield* db.chatImportChannel.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceChannelId: "asc" },
        select: { sourceChannelId: true, memberSourceIds: true, membersUnknown: true },
      });
      const made = yield* Ref.get(attempts);

      expect(Array.filter(made, (id) => id === "C2")).toHaveLength(3);
      expect(Array.filter(made, (id) => id === "C4")).toHaveLength(4);
      expect(channels).toEqual([
        { sourceChannelId: "C1", memberSourceIds: ["U-C1", "U2"], membersUnknown: false },
        { sourceChannelId: "C2", memberSourceIds: ["U-C2", "U2"], membersUnknown: false },
        { sourceChannelId: "C3", memberSourceIds: [], membersUnknown: true },
        { sourceChannelId: "C4", memberSourceIds: [], membersUnknown: true },
      ]);
    }).pipe(Effect.provide(testLayer(rateLimitedMembersSlack))),
  );

  it.effect("asks for a reconnect before reading Slack when the token cannot search", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImportWith("channels:read,users:read");
      yield* runSnapshot;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "scopeMissing",
        snapshotStatus: "failed",
        sourceWorkspaceName: null,
      });
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer(slackLayer({})))),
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
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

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

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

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
      const recorder = yield* ChatImportSchedulingRecorder;
      const posthog = yield* PosthogTest;

      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_failed",
      );

      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "authRevoked",
        snapshotStatus: "failed",
      });
      expect(events.map(({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, provider: "slack", stage: "snapshot", reason: "auth_revoked" },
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

  it.effect("stops the activity sweep when the token is revoked while members load", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;
      const sweep = yield* SweepInFlightTag;

      yield* seedImport;
      yield* runSnapshot.pipe(Effect.raceFirst(ticking));

      expect(yield* Deferred.isDone(sweep.interrupted)).toBe(true);
      expect(yield* Ref.get(sweep.searches)).toBe(2);

      yield* TestClock.adjust("5 minutes");

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(yield* Ref.get(sweep.searches)).toBe(2);
      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "authRevoked",
        snapshotStatus: "failed",
        proposalStatus: "idle",
        activitySweptAt: null,
      });
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer(revokedDuringMembersSlack))),
  );

  it.effect("records the failure code when the job runs out of attempts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* ChatImportSlackSnapshot.onFinalFailure?.(
        { importId: IMPORT_ID },
        Cause.fail(new SlackRateLimitedError({ operation: "usersList", retryAfterMs: 600_000 })),
      ) ?? Effect.void;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "rateLimited",
        snapshotStatus: "failed",
      });
    }).pipe(Effect.provide(testLayer(slackLayer({})))),
  );
});
