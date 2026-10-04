import type { FakeDiscordUser } from "./guild";
import { msToSnowflake, snowflakeToMs } from "@reintersect/discord-export";
import { Array, Option, pipe } from "effect";

export const FAKE_DISCORD_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

const THREAD_STARTER_TYPE = 21;

export interface FakeDiscordAttachment {
  readonly id: string;
  readonly filename: string;
  readonly content_type: string;
  readonly size: number;
  readonly url: string;
  readonly proxy_url: string;
  readonly width: number;
  readonly height: number;
}

export interface FakeDiscordReaction {
  readonly emoji: { readonly id: string | null; readonly name: string; readonly animated: boolean };
  readonly count: number;
  readonly count_details: { readonly burst: number; readonly normal: number };
  readonly me: boolean;
}

export interface FakeDiscordReference {
  readonly type: number;
  readonly message_id: string;
  readonly channel_id: string;
}

export interface FakeDiscordMessage {
  readonly id: string;
  readonly channel_id: string;
  readonly type: number;
  readonly content: string;
  readonly author: FakeDiscordUser;
  readonly timestamp: string;
  readonly edited_timestamp: null;
  readonly pinned: boolean;
  readonly mentions: ReadonlyArray<FakeDiscordUser>;
  readonly mention_roles: ReadonlyArray<string>;
  readonly mention_everyone: boolean;
  readonly attachments: ReadonlyArray<FakeDiscordAttachment>;
  readonly embeds: ReadonlyArray<never>;
  readonly reactions: ReadonlyArray<FakeDiscordReaction>;
  readonly components: ReadonlyArray<unknown>;
  readonly flags: number;
  readonly webhook_id: string | null;
  readonly message_reference: FakeDiscordReference | null;
  readonly referenced_message: FakeDiscordMessage | null;
  readonly thread: { readonly id: string; readonly name: string } | null;
}

export const snowflakeAt = (ms: number, sequence: number) =>
  (BigInt(msToSnowflake(ms)) + BigInt(sequence)).toString();

export const isoAt = (ms: number) => new Date(ms).toISOString();

interface WireMessageOptions extends Partial<Omit<FakeDiscordMessage, "id" | "channel_id">> {
  readonly id: string;
  readonly channelId: string;
  readonly author: FakeDiscordUser;
}

export const wireMessage = ({ id, channelId, author, ...fields }: WireMessageOptions) =>
  ({
    id,
    channel_id: channelId,
    type: 0,
    content: "",
    author,
    timestamp: isoAt(snowflakeToMs(id)),
    edited_timestamp: null,
    pinned: false,
    mentions: [],
    mention_roles: [],
    mention_everyone: false,
    attachments: [],
    embeds: [],
    reactions: [],
    components: [],
    flags: 0,
    webhook_id: null,
    message_reference: null,
    referenced_message: null,
    thread: null,
    ...fields,
  }) satisfies FakeDiscordMessage;

export const wireReaction = (emoji: FakeDiscordReaction["emoji"], count: number) =>
  ({
    emoji,
    count,
    count_details: { burst: 0, normal: count },
    me: false,
  }) satisfies FakeDiscordReaction;

export interface FakeDiscordThread {
  readonly id: string;
  readonly type: 11 | 12;
  readonly parent_id: string;
  readonly name: string;
  readonly owner_id: string;
  readonly last_message_id: string | null;
  readonly message_count: number;
  readonly total_message_sent: number;
  readonly member_count: number;
  readonly applied_tags: ReadonlyArray<string>;
  readonly flags: number;
  readonly thread_metadata: {
    readonly archived: boolean;
    readonly archive_timestamp: string;
    readonly auto_archive_duration: number;
    readonly locked: boolean;
    readonly create_timestamp: string;
  };
}

interface WireThreadOptions {
  readonly id: string;
  readonly type: FakeDiscordThread["type"];
  readonly parentId: string;
  readonly name: string;
  readonly owner: FakeDiscordUser;
  readonly messages: ReadonlyArray<FakeDiscordMessage>;
  readonly archivedAtMs: Option.Option<number>;
  readonly appliedTags?: ReadonlyArray<string>;
}

export const wireThread = ({
  id,
  type,
  parentId,
  name,
  owner,
  messages,
  archivedAtMs,
  appliedTags = [],
}: WireThreadOptions) => {
  const replies = Array.filter(
    messages,
    (message) => message.id !== id && message.type !== THREAD_STARTER_TYPE,
  );
  const createdAtMs = snowflakeToMs(id);

  return {
    id,
    type,
    parent_id: parentId,
    name,
    owner_id: owner.id,
    last_message_id: pipe(
      Array.last(messages),
      Option.map((message) => message.id),
      Option.getOrNull,
    ),
    message_count: replies.length,
    total_message_sent: replies.length,
    member_count: Array.dedupe(Array.map(messages, ({ author }) => author.id)).length,
    applied_tags: appliedTags,
    flags: 0,
    thread_metadata: {
      archived: Option.isSome(archivedAtMs),
      archive_timestamp: isoAt(Option.getOrElse(archivedAtMs, () => createdAtMs)),
      auto_archive_duration: 1440,
      locked: false,
      create_timestamp: isoAt(createdAtMs),
    },
  } satisfies FakeDiscordThread;
};
