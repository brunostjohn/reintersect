import type { IncomingMessage, ServerResponse } from "node:http";
import type { FakeDiscordConnect } from "./connectEmulator";
import type {
  ConnectHttpOptions,
  FakeDiscordConnectInteraction,
  FakeDiscordForumPost,
  FakeDiscordForumPostRequest,
  FakeDiscordInteractionSeed,
  FakeDiscordJoinRequest,
  FakeDiscordLeaveRequest,
  FakeDiscordPostRequest,
  FakeDiscordReactRequest,
  FakeDiscordRedeliverRequest,
  FakeDiscordUserRequest,
} from "./types";
import { Effect, Match, Option, Schema } from "effect";
import { FAKE_DISCORD_CONNECT_CONTROL_PREFIX } from "./connectClient";
import { seedConnectGuild } from "./connectGuild";
import { signDiscordInteraction } from "./connectKeys";
import {
  channelMessages,
  channelThreads,
  gatewayStatus,
  interactionResponses,
  lastDispatch,
} from "./connectProjection";

const E2E_BACKEND_URL = `http://127.0.0.1:${process.env.STACK_E2E_BACKEND_PORT ?? "3007"}`;

const SUB_COMMAND = 1;

const COMMAND_NAME = "reintersect";

interface ControlInput {
  readonly connect: FakeDiscordConnect;
  readonly url: URL;
  readonly body: string;
}

type ControlHandler = (input: ControlInput) => Promise<unknown>;

const parsed = <A>(body: string) => JSON.parse(body) as A;

const emulatorSeed = (seed: FakeDiscordInteractionSeed) =>
  Match.value(seed).pipe(
    Match.when({ kind: "command" }, ({ as, channelId, subcommand }) => ({
      kind: "command" as const,
      as,
      channelId,
      name: COMMAND_NAME,
      options: [{ name: subcommand, type: SUB_COMMAND, options: [] }],
    })),
    Match.when({ kind: "component" }, ({ as, channelId, customId, messageId }) => ({
      kind: "component" as const,
      as,
      channelId,
      customId,
      messageId,
    })),
    Match.exhaustive,
  );

const parseReply = (text: string) =>
  Option.getOrElse(Schema.decodeUnknownOption(Schema.parseJson())(text), () => text);

const seedUser = ({ connect, body }: ControlInput) => {
  const { username, globalName } = parsed<FakeDiscordUserRequest>(body);

  return connect.run(
    Effect.map(connect.emulator.seedUser({ username, globalName }), ({ id }) => ({
      id,
      username,
      name: globalName,
    })),
  );
};

const sendInteraction = async ({ connect, body }: ControlInput) => {
  const issued = await connect.run(
    connect.emulator.interaction(emulatorSeed(parsed<FakeDiscordInteractionSeed>(body))),
  );
  const signed = signDiscordInteraction(issued.payload);
  const response = await fetch(`${E2E_BACKEND_URL}/connect/discord/interactions`, {
    method: "POST",
    headers: signed.headers,
    body: signed.body,
  });

  return {
    id: issued.id,
    token: issued.token,
    status: response.status,
    body: parseReply(await response.text()),
  } satisfies FakeDiscordConnectInteraction;
};

const redeliver = async ({ connect, body }: ControlInput) => {
  const { type, id } = parsed<FakeDiscordRedeliverRequest>(body);
  const frame = await connect.run(lastDispatch(connect.gateway, type, id));

  if (Option.isNone(frame)) return { redelivered: false };

  await connect.run(connect.gateway.dispatch(type, frame.value.d));

  return { redelivered: true };
};

const joinGuild = ({ connect, body }: ControlInput) => {
  const { guildId, username, globalName } = parsed<FakeDiscordJoinRequest>(body);

  return connect.run(
    Effect.map(connect.emulator.join({ guildId, username, globalName }), ({ id }) => ({
      id,
      username,
      name: globalName,
    })),
  );
};

const GETS: Readonly<Record<string, ControlHandler>> = {
  gateway: ({ connect }) => connect.run(gatewayStatus(connect.gateway)),
  messages: ({ connect, url }) =>
    connect.run(channelMessages(connect.emulator, url.searchParams.get("channel") ?? "")),
  threads: ({ connect, url }) =>
    connect.run(channelThreads(connect.emulator, url.searchParams.get("parent") ?? "")),
  "interaction-responses": ({ connect, url }) =>
    connect.run(interactionResponses(connect.emulator, url.searchParams.get("token") ?? "")),
};

const POSTS: Readonly<Record<string, ControlHandler>> = {
  guilds: ({ connect, body }) =>
    connect.run(seedConnectGuild(connect.emulator, parsed<{ name: string }>(body).name)),
  users: seedUser,
  messages: ({ connect, body }) =>
    connect.run(
      Effect.map(
        connect.emulator.post(parsed<FakeDiscordPostRequest>(body)),
        ({ id, channelId }) => ({ id, channelId }),
      ),
    ),
  "forum-posts": ({ connect, body }) =>
    connect.run(
      Effect.map(
        connect.emulator.createPost(parsed<FakeDiscordForumPostRequest>(body)),
        ({ thread, message }): FakeDiscordForumPost => ({
          threadId: thread.id,
          messageId: message.id,
        }),
      ),
    ),
  reactions: ({ connect, body }) =>
    connect.run(Effect.asVoid(connect.emulator.react(parsed<FakeDiscordReactRequest>(body)))),
  members: joinGuild,
  "member-removals": ({ connect, body }) =>
    connect.run(Effect.asVoid(connect.emulator.leave(parsed<FakeDiscordLeaveRequest>(body)))),
  interactions: sendInteraction,
  redeliveries: redeliver,
};

const json = (response: ServerResponse, status: number, payload: unknown) => {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload ?? null));
};

const readText = (request: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];

    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });

export const serveConnectControl = ({ connect, request, response, url }: ConnectHttpOptions) => {
  if (!url.pathname.startsWith(FAKE_DISCORD_CONNECT_CONTROL_PREFIX)) return false;

  const name = url.pathname.slice(FAKE_DISCORD_CONNECT_CONTROL_PREFIX.length);
  const handler = (request.method === "POST" ? POSTS : GETS)[name];

  if (handler === undefined) {
    json(response, 404, { error: `No fake Discord control named ${name}` });
    return true;
  }

  readText(request)
    .then((body) => handler({ connect, url, body }))
    .then((payload) => json(response, 200, payload))
    .catch((error: unknown) => json(response, 500, { error: String(error) }));

  return true;
};
