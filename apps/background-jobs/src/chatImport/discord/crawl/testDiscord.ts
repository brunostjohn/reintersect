import { msToSnowflake, snowflakeToMs } from "@reintersect/discord-export";
import { Discord, DiscordTransport } from "@reintersect/effect/services";
import { Array, ConfigProvider, Layer } from "effect";

export interface DiscordStubRequest {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
}

export interface DiscordStubReply {
  readonly status: number;
  readonly body?: unknown;
}

export type DiscordStubHandler = (request: DiscordStubRequest) => DiscordStubReply;

export const TEST_GUILD_ID = "1000000000000000001";

const API_PREFIX = "/api/v10";

export const snowflakeAt = (iso: string, offset = 0) =>
  (BigInt(msToSnowflake(Date.parse(iso))) + BigInt(offset)).toString();

export const ok = (body: unknown): DiscordStubReply => ({ status: 200, body });

export const discordStubLayer = (handler: DiscordStubHandler) => {
  const makeRequest: DiscordTransport["makeRequest"] = (url, init) => {
    const parsed = new URL(url);
    const { status, body } = handler({
      method: init.method ?? "GET",
      path: parsed.pathname.replace(API_PREFIX, ""),
      query: parsed.searchParams,
    });

    const response = new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: body === undefined ? {} : { "content-type": "application/json" },
    });

    return Promise.resolve({
      body: null,
      bodyUsed: false,
      headers: response.headers,
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      arrayBuffer: () => response.arrayBuffer(),
      json: () => response.json(),
      text: () => response.text(),
    });
  };

  return Discord.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.succeed(DiscordTransport, DiscordTransport.make({ makeRequest }))),
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(new Map([["DISCORD_IMPORT_BOT_TOKEN", "bot-token"]])),
      ),
    ),
  );
};

interface WireAuthor {
  readonly id: string;
  readonly username: string;
  readonly bot?: boolean;
}

interface WireMessageOptions {
  readonly id: string;
  readonly channelId: string;
  readonly author: WireAuthor;
  readonly content?: string;
  readonly type?: number;
  readonly thread?: { readonly id: string; readonly name: string };
  readonly reference?: string;
  readonly attachments?: ReadonlyArray<{ readonly id: string; readonly url: string }>;
}

export const wireMessage = ({
  id,
  channelId,
  author,
  content = `message ${id}`,
  type = 0,
  thread,
  reference,
  attachments = [],
}: WireMessageOptions) => ({
  id,
  channel_id: channelId,
  type,
  content,
  author: {
    id: author.id,
    username: author.username,
    global_name: null,
    avatar: null,
    bot: author.bot ?? false,
  },
  timestamp: new Date(snowflakeToMs(id)).toISOString(),
  attachments: Array.map(attachments, (attachment) => ({
    id: attachment.id,
    filename: `${attachment.id}.png`,
    content_type: "image/png",
    size: 4,
    url: attachment.url,
  })),
  ...(thread === undefined ? {} : { thread }),
  ...(reference === undefined ? {} : { message_reference: { type: 0, message_id: reference } }),
});

interface WireThreadOptions {
  readonly id: string;
  readonly parentId: string;
  readonly name: string;
  readonly lastMessageId: string;
  readonly messageCount?: number;
  readonly type?: number;
}

export const wireThread = ({
  id,
  parentId,
  name,
  lastMessageId,
  messageCount = 1,
  type = 11,
}: WireThreadOptions) => ({
  id,
  type,
  parent_id: parentId,
  name,
  last_message_id: lastMessageId,
  message_count: messageCount,
});
