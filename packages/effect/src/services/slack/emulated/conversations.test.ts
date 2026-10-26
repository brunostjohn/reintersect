import { describe, expect, it } from "@effect/vitest";
import { Array, Chunk, Effect, Exit, Option, Redacted, Stream } from "effect";
import { SlackApiError, SlackPlatformCause } from "#errors/slack";
import { Slack } from "#services/slack/index";
import {
  installSlackEmulatorBot,
  SLACK_EMULATOR_CONNECT_APP,
  SLACK_EMULATOR_IMPORT_REDIRECT_URI,
  SLACK_EMULATOR_TEAM,
  SLACK_EMULATOR_USER_GROUPS,
  SlackEmulator,
  SlackEmulatorTestLayer,
} from "#testFixtures/slackEmulator";

const importToken = Effect.gen(function* () {
  const slack = yield* Slack;
  const emulator = yield* SlackEmulator;

  const authorizeUrl = slack.authorizeUrl({
    state: "import-state",
    redirectUri: SLACK_EMULATOR_IMPORT_REDIRECT_URI,
  });
  const { code } = yield* emulator.authorize({ authorizeUrl, person: "grace" });
  const grant = yield* slack.exchangeCode({
    code,
    redirectUri: SLACK_EMULATOR_IMPORT_REDIRECT_URI,
  });

  return grant.accessToken;
});

describe("Slack conversations against the emulator", () => {
  it.live("joins a public channel the bot was not in", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { accessToken: token } = yield* installSlackEmulatorBot("ada");
      const channelId = emulator.channels.launch;
      const before = yield* slack.conversationInfo({ token, channelId });
      const joined = yield* slack.joinConversation({ token, channelId });
      const after = yield* slack.conversationInfo({ token, channelId });

      expect(before).toMatchObject({ id: channelId, name: "launch", isMember: false });
      expect(joined).toStrictEqual({ channelId, name: "launch", isPrivate: false });
      expect(after).toMatchObject({ isMember: true, isPrivate: false, isArchived: false });
      expect(yield* emulator.members(channelId)).toContain(SLACK_EMULATOR_CONNECT_APP.botUserId);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("reports a channel that does not exist", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const { accessToken: token } = yield* installSlackEmulatorBot("ada");

      expect(
        yield* Effect.exit(slack.conversationInfo({ token, channelId: "C0MISSING" })),
      ).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "conversationsInfo",
            cause: new SlackPlatformCause({ code: "channel_not_found" }),
          }),
        ),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("lists the channels the bot can pick and hides private ones it is not in", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { accessToken: token } = yield* installSlackEmulatorBot("ada");
      const listed = yield* slack
        .listBotConversations(token)
        .pipe(Stream.runCollect, Effect.map(Chunk.toReadonlyArray));
      const ids = Array.map(listed, ({ id }) => id);

      expect(ids).toContain(emulator.channels.launch);
      expect(ids).not.toContain(emulator.channels.secret);
      expect(Array.findFirst(listed, ({ id }) => id === emulator.channels.launch)).toStrictEqual(
        Option.some(
          expect.objectContaining({ name: "launch", isPrivate: false, isArchived: false }),
        ),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("reads a person with their email for the bot", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { accessToken: token } = yield* installSlackEmulatorBot("ada");
      const ada = yield* slack.userInfo({ token, userId: emulator.people.ada.id });
      const grace = yield* slack.userInfo({ token, userId: emulator.people.grace.id });

      expect(ada).toMatchObject({
        id: emulator.people.ada.id,
        teamId: SLACK_EMULATOR_TEAM.id,
        name: "ada",
        realName: "Ada Lovelace",
        email: Option.some("ada@acme.test"),
        isAdmin: true,
        isBot: false,
        isDeleted: false,
      });
      expect(grace).toMatchObject({ isAdmin: false, email: Option.some("grace@acme.test") });
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live(
    "lists the workspace's user groups for the bot and refuses a token without the scope",
    () =>
      Effect.gen(function* () {
        const slack = yield* Slack;
        const emulator = yield* SlackEmulator;

        const { accessToken: token } = yield* installSlackEmulatorBot("ada");

        expect(yield* slack.listUserGroups(token)).toStrictEqual(
          Array.map(SLACK_EMULATOR_USER_GROUPS, ({ id, handle, name }) => ({ id, handle, name })),
        );
        expect(
          yield* Effect.exit(slack.listUserGroups(Redacted.make(emulator.people.grace.token))),
        ).toStrictEqual(
          Exit.fail(
            new SlackApiError({
              operation: "usergroupsList",
              cause: new SlackPlatformCause({ code: "missing_scope" }),
            }),
          ),
        );
      }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("reports a person who does not exist", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;

      const { accessToken: token } = yield* installSlackEmulatorBot("ada");

      expect(yield* Effect.exit(slack.userInfo({ token, userId: "U0MISSING" }))).toStrictEqual(
        Exit.fail(
          new SlackApiError({
            operation: "usersInfo",
            cause: new SlackPlatformCause({ code: "user_not_found" }),
          }),
        ),
      );
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("pins and unpins a notice and settles repeated calls", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const { accessToken: token } = yield* installSlackEmulatorBot("ada");
      const channelId = emulator.channels.launch;

      yield* slack.joinConversation({ token, channelId });

      const { ts } = yield* slack.postBotMessage({ token, channelId, text: "Connected" });

      yield* slack.pinMessage({ token, channelId, ts });
      yield* slack.pinMessage({ token, channelId, ts });

      const person = yield* importToken;
      const pinned = yield* emulator.pins(channelId);
      const listed = yield* slack.listPins({ token: person, channelId });

      yield* slack.unpinMessage({ token, channelId, ts });
      yield* slack.unpinMessage({ token, channelId, ts });

      expect(pinned).toEqual([ts]);
      expect(listed).toEqual([ts]);
      expect(yield* emulator.pins(channelId)).toEqual([]);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );

  it.live("reads channels, members, people and bookmarks with the import token", () =>
    Effect.gen(function* () {
      const slack = yield* Slack;
      const emulator = yield* SlackEmulator;

      const token = yield* importToken;
      const channelId = emulator.channels.launch;
      const conversations = yield* slack
        .listConversations(token)
        .pipe(Stream.runCollect, Effect.map(Chunk.toReadonlyArray));
      const members = yield* slack.listConversationMembers({ token, channelId });
      const users = yield* slack
        .listUsers(token)
        .pipe(Stream.runCollect, Effect.map(Chunk.toReadonlyArray));
      const bookmarks = yield* slack.listBookmarks({ token, channelId });

      expect(Array.map(conversations, ({ id }) => id)).toEqual(
        expect.arrayContaining([emulator.channels.launch, emulator.channels.secret]),
      );
      expect(members).toEqual(
        expect.arrayContaining([
          emulator.people.ada.id,
          emulator.people.grace.id,
          emulator.people.linus.id,
        ]),
      );
      expect(
        Array.findFirst(users, ({ id }) => id === emulator.people.linus.id).pipe(
          Option.map(({ realName, email }) => ({ realName, email })),
        ),
      ).toStrictEqual(
        Option.some({ realName: "Linus Pauling", email: Option.some("linus@acme.test") }),
      );
      expect(bookmarks).toEqual([]);
    }).pipe(Effect.provide(SlackEmulatorTestLayer)),
  );
});
