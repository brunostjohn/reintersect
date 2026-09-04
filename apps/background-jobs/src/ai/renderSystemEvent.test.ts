import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { renderSystemEvent, SystemEventDataInvalidError } from "#ai/renderSystemEvent";

const chat = { id: "conversation-1", memberId: "member-1", organizationId: "org-1" };
const untouchedPrisma = Layer.succeed(PrismaService, {} as never);

const event = (kind: string, data: unknown) => ({
  id: "system-1",
  kind,
  data,
  actorId: "member-1",
  createdAt: new Date("2026-08-28T10:00:00.000Z"),
});

const invalid = (kind: string) =>
  new SystemEventDataInvalidError({ conversationId: chat.id, systemEventId: "system-1", kind });

describe("renderSystemEvent", () => {
  it.effect("renders a summary event's summary as the body", () =>
    renderSystemEvent({
      chat,
      event: event("subagentFinished", { summary: "Research done." }),
    }).pipe(
      Effect.tap((rendered) =>
        Effect.sync(() => {
          expect(rendered).toStrictEqual({
            id: "system-1",
            kind: "subagentFinished",
            body: "Research done.",
          });
        }),
      ),
      Effect.provide(untouchedPrisma),
    ),
  );

  it.effect("fails malformed summary data with a typed error", () =>
    renderSystemEvent({ chat, event: event("subagentFinished", { text: "nope" }) }).pipe(
      Effect.exit,
      Effect.tap((exit) =>
        Effect.sync(() => {
          expect(exit).toStrictEqual(Exit.fail(invalid("subagentFinished")));
        }),
      ),
      Effect.provide(untouchedPrisma),
    ),
  );

  it.effect("renders a completed compaction event's summary as the body", () =>
    renderSystemEvent({
      chat,
      event: event("compaction", {
        status: "done",
        summary: "Everything so far.",
        durationMs: 1200,
      }),
    }).pipe(
      Effect.tap((rendered) =>
        Effect.sync(() => {
          expect(rendered).toStrictEqual({
            id: "system-1",
            kind: "compaction",
            body: "Everything so far.",
          });
        }),
      ),
      Effect.provide(untouchedPrisma),
    ),
  );

  it.effect("renders a pending compaction event as an empty body", () =>
    renderSystemEvent({ chat, event: event("compaction", { status: "pending" }) }).pipe(
      Effect.tap((rendered) =>
        Effect.sync(() => {
          expect(rendered).toStrictEqual({ id: "system-1", kind: "compaction", body: "" });
        }),
      ),
      Effect.provide(untouchedPrisma),
    ),
  );

  it.effect("fails malformed compaction data with a typed error", () =>
    renderSystemEvent({ chat, event: event("compaction", { summary: "no status" }) }).pipe(
      Effect.exit,
      Effect.tap((exit) =>
        Effect.sync(() => {
          expect(exit).toStrictEqual(Exit.fail(invalid("compaction")));
        }),
      ),
      Effect.provide(untouchedPrisma),
    ),
  );

  it.effect("fails malformed execute data before touching the database", () =>
    renderSystemEvent({
      chat,
      event: event("execute", { summary: "not an execute payload" }),
    }).pipe(
      Effect.exit,
      Effect.tap((exit) =>
        Effect.sync(() => {
          expect(exit).toStrictEqual(Exit.fail(invalid("execute")));
        }),
      ),
      Effect.provide(untouchedPrisma),
    ),
  );
});
