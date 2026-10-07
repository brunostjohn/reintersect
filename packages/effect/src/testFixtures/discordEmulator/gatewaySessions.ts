import type { DiscordEmulatorDispatch } from "#testFixtures/discordEmulator/types";
import { GatewayDispatchEvents, GatewayIntentBits, GatewayOpcodes } from "discord-api-types/v10";
import { Array, Option, Predicate, Record } from "effect";
import { hasBits } from "#testFixtures/discordEmulator/bits";

const DEFAULT_HEARTBEAT_INTERVAL_MS = 45_000;

const SESSION_ID_PREFIX = "emulated-discord-session-";

const REQUIRED_INTENTS: Record.ReadonlyRecord<string, number> = {
  [GatewayDispatchEvents.GuildCreate]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.GuildUpdate]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.GuildDelete]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.GuildRoleCreate]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.GuildRoleUpdate]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.GuildRoleDelete]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.ChannelCreate]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.ChannelUpdate]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.ChannelDelete]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.ChannelPinsUpdate]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.ThreadCreate]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.ThreadUpdate]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.ThreadDelete]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.ThreadListSync]: GatewayIntentBits.Guilds,
  [GatewayDispatchEvents.GuildMemberAdd]: GatewayIntentBits.GuildMembers,
  [GatewayDispatchEvents.GuildMemberUpdate]: GatewayIntentBits.GuildMembers,
  [GatewayDispatchEvents.GuildMemberRemove]: GatewayIntentBits.GuildMembers,
  [GatewayDispatchEvents.WebhooksUpdate]: GatewayIntentBits.GuildWebhooks,
  [GatewayDispatchEvents.MessageCreate]: GatewayIntentBits.GuildMessages,
  [GatewayDispatchEvents.MessageUpdate]: GatewayIntentBits.GuildMessages,
  [GatewayDispatchEvents.MessageDelete]: GatewayIntentBits.GuildMessages,
  [GatewayDispatchEvents.MessageDeleteBulk]: GatewayIntentBits.GuildMessages,
  [GatewayDispatchEvents.MessageReactionAdd]: GatewayIntentBits.GuildMessageReactions,
  [GatewayDispatchEvents.MessageReactionRemove]: GatewayIntentBits.GuildMessageReactions,
  [GatewayDispatchEvents.MessageReactionRemoveAll]: GatewayIntentBits.GuildMessageReactions,
  [GatewayDispatchEvents.MessageReactionRemoveEmoji]: GatewayIntentBits.GuildMessageReactions,
};

const CONTENT_EVENTS: ReadonlyArray<string> = [
  GatewayDispatchEvents.MessageCreate,
  GatewayDispatchEvents.MessageUpdate,
];

const WITHHELD_CONTENT = { content: "", embeds: [], attachments: [], components: [] };

export interface DiscordGatewayFrame {
  readonly op: number;
  readonly t: string | null;
  readonly s: number | null;
  readonly d: unknown;
}

export interface DiscordGatewaySession {
  readonly id: string;
  readonly botUserId: string;
  readonly intents: number;
  readonly sequence: number;
  readonly log: ReadonlyArray<DiscordGatewayFrame>;
  readonly connectionId: Option.Option<number>;
}

export interface DiscordGatewayReceived {
  readonly connectionId: number;
  readonly op: number;
  readonly data: unknown;
}

export interface DiscordGatewayState {
  readonly sessions: ReadonlyArray<DiscordGatewaySession>;
  readonly sessionCount: number;
  readonly connectionIds: ReadonlyArray<number>;
  readonly received: ReadonlyArray<DiscordGatewayReceived>;
  readonly identifyRejection: Option.Option<number>;
  readonly heartbeatAcks: boolean;
  readonly heartbeatIntervalMs: number;
}

export interface DiscordGatewayOutbound {
  readonly connectionId: number;
  readonly frame: DiscordGatewayFrame;
}

export interface DiscordGatewayPublication extends DiscordEmulatorDispatch {
  readonly sessionId?: string;
}

export interface DiscordGatewayIdentity {
  readonly connectionId: number;
  readonly botUserId: string;
  readonly intents: number;
}

export interface DiscordGatewayResumption {
  readonly connectionId: number;
  readonly sessionId: string;
  readonly sequence: number;
}

export const INITIAL_DISCORD_GATEWAY_STATE: DiscordGatewayState = {
  sessions: [],
  sessionCount: 0,
  connectionIds: [],
  received: [],
  identifyRejection: Option.none(),
  heartbeatAcks: true,
  heartbeatIntervalMs: DEFAULT_HEARTBEAT_INTERVAL_MS,
};

export const controlFrame = (op: number, d: unknown): DiscordGatewayFrame => ({
  op,
  d,
  s: null,
  t: null,
});

const receives = ({ intents }: DiscordGatewaySession, type: string) =>
  Option.match(Record.get(REQUIRED_INTENTS, type), {
    onNone: () => true,
    onSome: (intent) => hasBits(intents, intent),
  });

const visible = ({ intents }: DiscordGatewaySession, { type, data }: DiscordEmulatorDispatch) =>
  Array.contains(CONTENT_EVENTS, type) &&
  !hasBits(intents, GatewayIntentBits.MessageContent) &&
  Predicate.isReadonlyRecord(data)
    ? { ...data, ...WITHHELD_CONTENT }
    : data;

export const sessionOn = ({ sessions }: DiscordGatewayState, connectionId: number) =>
  Array.findFirst(sessions, (session) => Option.contains(session.connectionId, connectionId));

export const publish = (state: DiscordGatewayState, dispatch: DiscordGatewayPublication) => {
  const published = Array.map(state.sessions, (session) => {
    const targeted = dispatch.sessionId === undefined || dispatch.sessionId === session.id;

    if (!(targeted && receives(session, dispatch.type))) return [session, Option.none()] as const;

    const frame: DiscordGatewayFrame = {
      op: GatewayOpcodes.Dispatch,
      t: dispatch.type,
      s: session.sequence + 1,
      d: visible(session, dispatch),
    };

    return [
      { ...session, sequence: session.sequence + 1, log: Array.append(session.log, frame) },
      Option.map(session.connectionId, (connectionId) => ({ connectionId, frame })),
    ] as const;
  });

  return [
    Array.getSomes(Array.map(published, ([, outbound]) => outbound)),
    { ...state, sessions: Array.map(published, ([session]) => session) },
  ] as const;
};

export const openSession = (
  state: DiscordGatewayState,
  { connectionId, botUserId, intents }: DiscordGatewayIdentity,
) => {
  const sessionCount = state.sessionCount + 1;
  const session: DiscordGatewaySession = {
    id: `${SESSION_ID_PREFIX}${sessionCount}`,
    botUserId,
    intents,
    sequence: 0,
    log: [],
    connectionId: Option.some(connectionId),
  };

  return [
    session.id,
    { ...state, sessionCount, sessions: Array.append(state.sessions, session) },
  ] as const;
};

export const resumeSession = (
  state: DiscordGatewayState,
  { connectionId, sessionId, sequence }: DiscordGatewayResumption,
) =>
  Option.match(
    Array.findFirst(state.sessions, ({ id }) => id === sessionId),
    {
      onNone: () => [Option.none<ReadonlyArray<DiscordGatewayFrame>>(), state] as const,
      onSome: (session) =>
        [
          Option.some(Array.filter(session.log, ({ s }) => s !== null && s > sequence)),
          {
            ...state,
            sessions: Array.map(state.sessions, (existing) =>
              existing.id === sessionId
                ? { ...existing, connectionId: Option.some(connectionId) }
                : existing,
            ),
          },
        ] as const,
    },
  );

export const detach = (state: DiscordGatewayState, connectionId: number): DiscordGatewayState => ({
  ...state,
  sessions: Array.map(state.sessions, (session) =>
    Option.contains(session.connectionId, connectionId)
      ? { ...session, connectionId: Option.none() }
      : session,
  ),
});

export const invalidate = (
  state: DiscordGatewayState,
  connectionId: number,
): DiscordGatewayState => ({
  ...state,
  sessions: Array.filter(
    state.sessions,
    (session) => !Option.contains(session.connectionId, connectionId),
  ),
});
