import { describe, expect, it } from "@effect/vitest";
import { DiscordApi } from "@reintersect/effect/services";
import { Option } from "effect";
import {
  classifyDiscordEvent,
  DiscordInbound,
  DiscordReactionChange,
} from "#connect/discord/event";

const { GatewayDispatchEvents: Events } = DiscordApi;

const MESSAGE_ID = "1300000000000000001";
const CHANNEL_ID = "1200000000000000001";

const wireMessage = {
  id: MESSAGE_ID,
  channel_id: CHANNEL_ID,
  guild_id: "1100000000000000001",
  type: 0,
  content: "Shipping on Thursday.",
  author: { id: "1400000000000000001", username: "grace", global_name: "Grace Hopper" },
  member: { nick: "Amazing Grace", roles: [] },
  timestamp: "2026-10-04T12:00:00.000000+00:00",
  edited_timestamp: "2026-10-04T12:05:00.000000+00:00",
};

describe("classifyDiscordEvent", () => {
  it("refreshes partial embed updates instead of treating missing content as an empty edit", () => {
    expect(
      classifyDiscordEvent({
        t: Events.MessageUpdate,
        d: { id: MESSAGE_ID, channel_id: CHANNEL_ID, embeds: [] },
      }),
    ).toEqual(DiscordInbound.EmbedsUpdated({ messageId: MESSAGE_ID, channelId: CHANNEL_ID }));
  });

  it("reads an edit with its edit time and the author's server profile", () => {
    const inbound = classifyDiscordEvent({ t: Events.MessageUpdate, d: wireMessage });

    expect(inbound).toMatchObject({
      _tag: "Edited",
      editedAt: new Date("2026-10-04T12:05:00.000Z"),
      message: {
        createdAt: new Date("2026-10-04T12:00:00.000Z"),
        member: Option.some({ nick: Option.some("Amazing Grace"), avatar: Option.none() }),
      },
    });
  });

  it("classifies emoji removals and full clears", () => {
    const emoji = { id: null, name: "👍" };

    expect(
      classifyDiscordEvent({
        t: Events.MessageReactionRemoveEmoji,
        d: { message_id: MESSAGE_ID, channel_id: CHANNEL_ID, emoji },
      }),
    ).toEqual(
      DiscordInbound.Reacted({
        change: DiscordReactionChange.EmojiCleared({
          messageId: MESSAGE_ID,
          emoji: { id: Option.none(), name: Option.some("👍") },
        }),
      }),
    );
    expect(
      classifyDiscordEvent({
        t: Events.MessageReactionRemoveAll,
        d: { message_id: MESSAGE_ID, channel_id: CHANNEL_ID },
      }),
    ).toEqual(
      DiscordInbound.Reacted({ change: DiscordReactionChange.Cleared({ messageId: MESSAGE_ID }) }),
    );
  });

  it("ignores payloads it cannot use", () => {
    expect(classifyDiscordEvent({ t: Events.MessageCreate, d: { id: MESSAGE_ID } })).toEqual(
      DiscordInbound.Ignored({ reason: "invalid_message" }),
    );
    expect(
      classifyDiscordEvent({
        t: Events.MessageReactionAdd,
        d: { message_id: MESSAGE_ID, channel_id: CHANNEL_ID },
      }),
    ).toEqual(DiscordInbound.Ignored({ reason: "incomplete_reaction" }));
    expect(
      classifyDiscordEvent({ t: Events.ThreadUpdate, d: { id: CHANNEL_ID, type: 11 } }),
    ).toEqual(DiscordInbound.Ignored({ reason: "unnamed_thread" }));
    expect(classifyDiscordEvent({ t: Events.TypingStart, d: {} })).toEqual(
      DiscordInbound.Ignored({ reason: "unsupported_event" }),
    );
  });
});
