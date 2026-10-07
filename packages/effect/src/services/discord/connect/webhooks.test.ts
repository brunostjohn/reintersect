import type { DiscordMessageComponent } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { ButtonStyle, ComponentType } from "discord-api-types/v10";
import { Effect, Redacted, Tracer } from "effect";
import { DiscordRequestError } from "#errors/discord";
import { DiscordConnect } from "./service";
import {
  CONNECT_API,
  json,
  noContent,
  reply,
  sentCalls,
  sentJson,
  stubDiscord,
  withDiscordConnect,
} from "./testing";

const WEBHOOK = { id: "W1", token: Redacted.make("webhook-token") };

const NO_MENTIONS = { parse: [], users: [], roles: [] };

const withRecordedSpans = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const native = yield* Effect.tracer;

    const spans: Array<Tracer.Span> = [];
    const recording = Tracer.make({
      span: (...args) => {
        const span = native.span(...args);
        spans.push(span);
        return span;
      },
      context: (f, fiber) => native.context(f, fiber),
    });
    const result = yield* Effect.withTracer(effect, recording);

    return { result, spans };
  });

describe("DiscordConnect webhooks", () => {
  it.effect("creates a channel webhook and keeps its token redacted", () => {
    const stub = stubDiscord([
      json({ id: "W1", token: "webhook-token", name: "Reintersect", channel_id: "C1", type: 1 }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const webhook = yield* discord.createWebhook({ channelId: "C1", name: "Reintersect" });

      expect(webhook.id).toBe("W1");
      expect(Redacted.value(webhook.token)).toBe("webhook-token");
      expect(JSON.stringify(webhook)).not.toContain("webhook-token");
      expect(sentCalls(stub.sent)).toEqual([`POST ${CONNECT_API}/channels/C1/webhooks`]);
      expect(sentJson(stub.sent[0])).toEqual({ name: "Reintersect" });
      expect(stub.sent[0]?.headers).toMatchObject({ Authorization: "Bot connect-bot-token" });
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("posts as a person into a thread and waits for the created message", () => {
    const stub = stubDiscord([json({ id: "M5", channel_id: "T1", webhook_id: "W1" })]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const { result, spans } = yield* withRecordedSpans(
        discord.executeWebhook({
          webhook: WEBHOOK,
          threadId: "T1",
          content: "Shipped the fix",
          username: "Ada Lovelace",
          avatarUrl: "https://cdn.reintersect.test/ada.png",
          allowedMentions: { users: ["U2"] },
          flags: 4,
        }),
      );

      expect(result).toEqual({ id: "M5", channelId: "T1" });
      expect(sentCalls(stub.sent)).toEqual([
        `POST ${CONNECT_API}/webhooks/W1/webhook-token?wait=true&thread_id=T1`,
      ]);
      expect(sentJson(stub.sent[0])).toEqual({
        content: "Shipped the fix",
        allowed_mentions: { parse: [], users: ["U2"], roles: [] },
        flags: 4,
        username: "Ada Lovelace",
        avatar_url: "https://cdn.reintersect.test/ada.png",
      });
      expect(stub.sent[0]?.headers).not.toHaveProperty("Authorization");

      const annotated = JSON.stringify(spans.flatMap((span) => [...span.attributes.values()]));

      expect(annotated).toContain("W1");
      expect(annotated).not.toContain("webhook-token");
      expect(annotated).not.toContain("Shipped the fix");
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("opens a forum post with tags and sends components when asked", () => {
    const stub = stubDiscord([json({ id: "T9", channel_id: "T9" })]);
    const components: ReadonlyArray<DiscordMessageComponent> = [
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Link,
            label: "Open",
            url: "https://rei.test/c/1",
          },
        ],
      },
    ];

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const created = yield* discord.executeWebhook({
        webhook: WEBHOOK,
        threadName: "Billing export fails",
        appliedTags: ["TAG1"],
        content: "Steps to reproduce",
        components,
        embeds: [{ title: "Decision", description: "Ship on Friday" }],
        username: "Grace Hopper",
        allowedMentions: { users: [] },
      });

      expect(created).toEqual({ id: "T9", channelId: "T9" });
      expect(sentCalls(stub.sent)).toEqual([
        `POST ${CONNECT_API}/webhooks/W1/webhook-token?wait=true&with_components=true`,
      ]);
      expect(sentJson(stub.sent[0])).toEqual({
        content: "Steps to reproduce",
        embeds: [{ title: "Decision", description: "Ship on Friday" }],
        components,
        allowed_mentions: NO_MENTIONS,
        username: "Grace Hopper",
        thread_name: "Billing export fails",
        applied_tags: ["TAG1"],
      });
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("edits and deletes a webhook message inside its thread", () => {
    const stub = stubDiscord([json({ id: "M5", channel_id: "T1" }), noContent, noContent]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const edited = yield* discord.editWebhookMessage({
        webhook: WEBHOOK,
        messageId: "M5",
        threadId: "T1",
        content: "Shipped the fix (edited)",
        allowedMentions: { users: [] },
      });
      yield* discord.deleteWebhookMessage({ webhook: WEBHOOK, messageId: "M5", threadId: "T1" });
      yield* discord.deleteWebhookMessage({ webhook: WEBHOOK, messageId: "M6" });

      expect(edited).toEqual({ id: "M5", channelId: "T1" });
      expect(sentCalls(stub.sent)).toEqual([
        `PATCH ${CONNECT_API}/webhooks/W1/webhook-token/messages/M5?thread_id=T1`,
        `DELETE ${CONNECT_API}/webhooks/W1/webhook-token/messages/M5?thread_id=T1`,
        `DELETE ${CONNECT_API}/webhooks/W1/webhook-token/messages/M6`,
      ]);
      expect(sentJson(stub.sent[0])).toEqual({
        content: "Shipped the fix (edited)",
        allowed_mentions: NO_MENTIONS,
      });
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("deletes a webhook as the bot and reports a webhook that is gone", () => {
    const stub = stubDiscord([
      noContent,
      () => reply(404, { message: "Unknown Webhook", code: 10_015 }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      yield* discord.deleteWebhook({ webhookId: "W1" });
      const gone = yield* discord
        .executeWebhook({
          webhook: WEBHOOK,
          content: "hi",
          username: "Ada",
          allowedMentions: { users: [] },
        })
        .pipe(Effect.flip);

      expect(sentCalls(stub.sent)[0]).toBe(`DELETE ${CONNECT_API}/webhooks/W1`);
      expect(stub.sent[0]?.headers).toMatchObject({ Authorization: "Bot connect-bot-token" });
      expect(gone).toStrictEqual(
        new DiscordRequestError({
          operation: "executeWebhook",
          reason: "notFound",
          status: 404,
          code: 10_015,
        }),
      );
      expect(stub.sent).toHaveLength(2);
    }).pipe(withDiscordConnect(stub));
  });
});
