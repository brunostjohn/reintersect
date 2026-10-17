import type { EventPayload } from "@reintersect/sdk/app";
import { createReintersectApp, defineEvent, defineReference } from "@reintersect/sdk/app";
import { createTestHost } from "@reintersect/sdk/testing";
import { describe, expect, it } from "vitest";

const Task = defineReference("task", {
  patterns: { task: "https://tasks.example.com/tasks/:id" },
  resolve: async ({ params }) => ({ externalId: params.id, title: `Task ${params.id}` }),
  search: async () => [],
});

const Indexer = defineEvent(
  "decision.published",
  { scopes: ["search:write", "memories:write"] },
  async ({ decision, reintersect }) => {
    await reintersect.searchObjects.upsert({
      kind: Task.kind,
      externalId: decision.id,
      title: decision.title,
      url: `https://tasks.example.com/tasks/${decision.id}`,
      updatedAt: decision.publishedAt,
      visibility: { circleIds: [decision.circleId] },
    });
    await reintersect.searchObjects.remove({ kind: Task.kind, externalId: "TASK-1" });
    await reintersect.memories.create({
      text: decision.summary,
      circleId: decision.circleId,
      source: { url: decision.url, title: decision.title },
    });
  },
);

const app = createReintersectApp({ name: "Tasks" }).addReference(Task).addEvent(Indexer);

const published = (id: string): EventPayload<"decision.published"> => ({
  decision: {
    id,
    conversationId: "conv_1",
    circleId: "circle_1",
    circleName: "Launches",
    title: "Ship it",
    summary: "We ship on Friday",
    url: "https://app.reintersect.com/d/1",
    version: 1,
    publishedAt: new Date("2026-10-05T09:00:00Z"),
  },
});

describe("search objects and memories in the test host", () => {
  it("records upserts, removals and memories as pushes", async () => {
    const host = createTestHost(app, { now: new Date("2026-10-05T09:00:00Z") });

    await host.emit("decision.published", published("TASK-42"));

    expect(await host.pushesOf("searchObjects.upsert")).toEqual([
      {
        operation: "searchObjects.upsert",
        reference: { kind: "task", externalId: "TASK-42" },
        title: "Ship it",
        url: "https://tasks.example.com/tasks/TASK-42",
        subtitle: undefined,
        body: undefined,
        updatedAt: new Date("2026-10-05T09:00:00Z"),
        visibility: { circleIds: ["circle_1"] },
      },
    ]);
    expect(await host.expectPushed("searchObjects.remove")).toEqual({
      operation: "searchObjects.remove",
      reference: { kind: "task", externalId: "TASK-1" },
    });
    expect(await host.expectPushed("memories.create")).toEqual({
      operation: "memories.create",
      text: "We ship on Friday",
      circleId: "circle_1",
      aboutMemberId: undefined,
      source: { url: "https://app.reintersect.com/d/1", title: "Ship it" },
    });
  });
});
