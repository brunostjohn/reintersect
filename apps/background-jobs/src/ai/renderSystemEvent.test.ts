import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { renderCompactionBody } from "#ai/compaction/render";
import { renderSystemEvent, SystemEventDataInvalidError } from "#ai/renderSystemEvent";

const chat = { id: "conversation-1", memberId: "member-1", organizationId: "org-1" };
const CHECKPOINT_SORT_PATH = "01J000000000000000000000ZZ";
const untouchedPrisma = Layer.succeed(PrismaService, {} as never);

const runningTaskRow = {
  id: "task-1",
  kind: "Command",
  description: "pnpm test --filter api",
  state: "Running",
  summary: null,
  commandId: "command-1",
  repository: null,
  startedAt: new Date("2026-08-28T09:59:00.000Z"),
  finishedAt: null,
};

const retainedPrisma = Layer.succeed(PrismaService, {
  memberAgentConversationTask: { findMany: () => Effect.succeed([runningTaskRow]) },
  memberAgentConversationEvent: {
    findMany: () =>
      Effect.succeed([
        {
          id: "event-1",
          sortPath: "event-1",
          userMessageId: "user-1",
          userMessage: {
            id: "user-1",
            content: {
              type: "doc",
              content: [{ type: "paragraph", content: [{ type: "text", text: "Sort my inbox" }] }],
            },
            author: { user: { firstName: "Ada", lastName: "Lovelace" } },
            attachments: [],
          },
        },
      ]),
  },
} as never);

const event = (kind: string, data: unknown) => ({
  id: "system-1",
  kind,
  data,
  actorId: "member-1",
  createdAt: new Date("2026-08-28T10:00:00.000Z"),
});

const render = (kind: string, data: unknown) =>
  renderSystemEvent({
    chat,
    event: event(kind, data),
    sortPath: CHECKPOINT_SORT_PATH,
    attributeSenders: false,
  });

const invalid = (kind: string) =>
  new SystemEventDataInvalidError({ conversationId: chat.id, systemEventId: "system-1", kind });

describe("renderSystemEvent", () => {
  it.effect("renders a summary event's summary as the body", () =>
    render("subagentFinished", { summary: "Research done." }).pipe(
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
    render("subagentFinished", { text: "nope" }).pipe(
      Effect.exit,
      Effect.tap((exit) =>
        Effect.sync(() => {
          expect(exit).toStrictEqual(Exit.fail(invalid("subagentFinished")));
        }),
      ),
      Effect.provide(untouchedPrisma),
    ),
  );

  it.effect("renders a completed compaction with the summary and the retained user messages", () =>
    render("compaction", {
      status: "done",
      summary: "Everything so far.",
      durationMs: 1200,
    }).pipe(
      Effect.tap((rendered) =>
        Effect.sync(() => {
          expect(rendered).toStrictEqual({
            id: "system-1",
            kind: "compaction",
            body: renderCompactionBody({
              summary: "Everything so far.",
              retainedUserMessages: ["Sort my inbox"],
              runningTasks: [
                {
                  taskId: "task-1",
                  kind: "command",
                  description: "pnpm test --filter api",
                  state: "running",
                  commandId: "command-1",
                  startedAt: "2026-08-28T09:59:00.000Z",
                },
              ],
            }),
          });
          expect(rendered.body).toContain("Everything so far.");
          expect(rendered.body).toContain("Sort my inbox");
          expect(rendered.body).toContain("## Running tasks");
        }),
      ),
      Effect.provide(retainedPrisma),
    ),
  );

  it.effect("renders a pending compaction event as an empty body", () =>
    render("compaction", { status: "pending" }).pipe(
      Effect.tap((rendered) =>
        Effect.sync(() => {
          expect(rendered).toStrictEqual({ id: "system-1", kind: "compaction", body: "" });
        }),
      ),
      Effect.provide(untouchedPrisma),
    ),
  );

  it.effect("fails malformed compaction data with a typed error", () =>
    render("compaction", { summary: "no status" }).pipe(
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
    render("execute", { summary: "not an execute payload" }).pipe(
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
