import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { decodeSlackEnvelope } from "#schema/slackEvents";

const callback = (event: Record<string, unknown>) => ({
  token: "legacy-verification-token",
  team_id: "T0VENDOR",
  api_app_id: "A0CONNECT",
  type: "event_callback",
  event_id: "Ev0FIXTURE",
  event_time: 1_790_596_800,
  is_ext_shared_channel: false,
  authorizations: [
    { team_id: "T0VENDOR", user_id: "U0BOT", is_bot: true, is_enterprise_install: false },
  ],
  event,
});

const RICH_TEXT_BLOCKS = [
  {
    type: "rich_text",
    block_id: "b1",
    elements: [
      { type: "rich_text_section", elements: [{ type: "text", text: "Shipped the fix" }] },
    ],
  },
];

const decodeEvent = (event: Record<string, unknown>) =>
  decodeSlackEnvelope(callback(event)).pipe(
    Effect.map((envelope) => (envelope.type === "event_callback" ? envelope.event : null)),
  );

describe("SlackEnvelopeSchema", () => {
  it.effect("decodes a plain message with rich text blocks and files", () =>
    Effect.gen(function* () {
      const event = yield* decodeEvent({
        type: "message",
        subtype: "file_share",
        channel: "C0SHARED",
        user: "U0VENDOR",
        text: "Shipped the fix",
        blocks: RICH_TEXT_BLOCKS,
        ts: "1790596800.000100",
        thread_ts: "1790596700.000100",
        channel_type: "channel",
        user_team: "T0VENDOR",
        source_team: "T0VENDOR",
        client_msg_id: "c1f8f7a2",
        files: [
          {
            id: "F0FILE",
            name: "trace.png",
            mimetype: "image/png",
            size: 2048,
            url_private_download: "https://files.slack.com/files-pri/T0-F0/download/trace.png",
            mode: "hosted",
            is_external: false,
            thumb_64: "ignored",
          },
        ],
      });

      expect(event).toMatchObject({
        type: "message",
        subtype: "file_share",
        thread_ts: "1790596700.000100",
        blocks: RICH_TEXT_BLOCKS,
        files: [{ id: "F0FILE", size: 2048, mode: "hosted" }],
      });
      expect(event).not.toHaveProperty("client_msg_id");
      expect(event).not.toHaveProperty("files.0.thumb_64");
    }),
  );

  it.effect("decodes message_changed with the edited message", () =>
    Effect.gen(function* () {
      const event = yield* decodeEvent({
        type: "message",
        subtype: "message_changed",
        hidden: true,
        channel: "C0SHARED",
        ts: "1790596900.000200",
        message: {
          type: "message",
          user: "U0VENDOR",
          text: "Shipped the fix today",
          blocks: RICH_TEXT_BLOCKS,
          ts: "1790596800.000100",
          edited: { user: "U0VENDOR", ts: "1790596900.000000" },
        },
        previous_message: {
          type: "message",
          user: "U0VENDOR",
          text: "Shipped the fix",
          ts: "1790596800.000100",
        },
      });

      expect(event).toMatchObject({
        subtype: "message_changed",
        hidden: true,
        message: { ts: "1790596800.000100", edited: { ts: "1790596900.000000" } },
        previous_message: { text: "Shipped the fix" },
      });
    }),
  );

  it.effect("decodes message_deleted", () =>
    Effect.gen(function* () {
      const event = yield* decodeEvent({
        type: "message",
        subtype: "message_deleted",
        hidden: true,
        channel: "C0SHARED",
        ts: "1790597000.000300",
        deleted_ts: "1790596800.000100",
        previous_message: {
          type: "message",
          user: "U0VENDOR",
          text: "Oops",
          ts: "1790596800.000100",
        },
      });

      expect(event).toMatchObject({ subtype: "message_deleted", deleted_ts: "1790596800.000100" });
    }),
  );

  it.effect("decodes bot messages", () =>
    Effect.gen(function* () {
      const event = yield* decodeEvent({
        type: "message",
        subtype: "bot_message",
        channel: "C0SHARED",
        bot_id: "B0CONNECT",
        app_id: "A0CONNECT",
        text: "Mirrored reply",
        ts: "1790597100.000400",
      });

      expect(event).toMatchObject({ bot_id: "B0CONNECT", app_id: "A0CONNECT" });
    }),
  );

  it.effect("decodes reactions on messages and files", () =>
    Effect.gen(function* () {
      const added = yield* decodeEvent({
        type: "reaction_added",
        user: "U0VENDOR",
        reaction: "thumbsup",
        item_user: "U0BOT",
        item: { type: "message", channel: "C0SHARED", ts: "1790596800.000100" },
        event_ts: "1790597200.000500",
      });
      const removed = yield* decodeEvent({
        type: "reaction_removed",
        user: "U0VENDOR",
        reaction: "eyes",
        item: { type: "file", file: "F0FILE" },
        event_ts: "1790597300.000600",
      });

      expect(added).toMatchObject({
        type: "reaction_added",
        item: { type: "message", channel: "C0SHARED" },
      });
      expect(removed).toMatchObject({ type: "reaction_removed", item: { type: "file" } });
    }),
  );

  it.effect("decodes channel membership changes", () =>
    Effect.gen(function* () {
      const joined = yield* decodeEvent({
        type: "member_joined_channel",
        user: "U0VENDOR",
        channel: "C0SHARED",
        channel_type: "C",
        team: "T0VENDOR",
        inviter: "U0ADMIN",
      });
      const left = yield* decodeEvent({
        type: "member_left_channel",
        user: "U0VENDOR",
        channel: "C0SHARED",
        channel_type: "C",
        team: "T0VENDOR",
      });

      expect(joined).toMatchObject({ type: "member_joined_channel", inviter: "U0ADMIN" });
      expect(left).toMatchObject({ type: "member_left_channel", channel: "C0SHARED" });
    }),
  );

  it.effect("decodes user_change profiles", () =>
    Effect.gen(function* () {
      const event = yield* decodeEvent({
        type: "user_change",
        user: {
          id: "U0VENDOR",
          team_id: "T0VENDOR",
          deleted: false,
          name: "vendor",
          profile: {
            real_name: "Vera Vendor",
            display_name: "vera",
            image_72: "https://avatars.slack-edge.com/72.png",
            image_192: "https://avatars.slack-edge.com/192.png",
          },
        },
        event_ts: "1790597400.000700",
      });

      expect(event).toMatchObject({
        type: "user_change",
        user: { id: "U0VENDOR", profile: { display_name: "vera" } },
      });
    }),
  );

  it.effect("decodes app_uninstalled and tokens_revoked", () =>
    Effect.gen(function* () {
      const uninstalled = yield* decodeEvent({ type: "app_uninstalled" });
      const revoked = yield* decodeEvent({
        type: "tokens_revoked",
        tokens: { oauth: ["U0VENDOR"], bot: ["U0BOT"] },
      });

      expect(uninstalled).toEqual({ type: "app_uninstalled" });
      expect(revoked).toEqual({
        type: "tokens_revoked",
        tokens: { oauth: ["U0VENDOR"], bot: ["U0BOT"] },
      });
    }),
  );

  it.effect("keeps unknown event types on the fallback variant", () =>
    Effect.gen(function* () {
      const event = yield* decodeEvent({ type: "channel_rename", channel: { id: "C0SHARED" } });

      expect(event).toEqual({ type: "channel_rename" });
    }),
  );

  it.effect("rejects a malformed modeled event instead of falling back", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(decodeEvent({ type: "message", text: "no channel" }));

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});
