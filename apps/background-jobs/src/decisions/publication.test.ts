import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { publishCurrentDecisionRun } from "#decisions/publication";

const run = {
  id: "run-1",
  postId: "post-1",
  createdAt: new Date("2026-09-30T12:00:00.000Z"),
  failureReason: null,
  resultDecisionId: "decision-1",
  post: { teamId: "team-1" },
  requestedByMember: { userId: "user-1", organizationId: "org-1" },
  decision: {
    document: { type: "doc", content: [] },
    participants: [{ role: "action_owner" }, { role: "decision_maker" }],
    resources: [
      { provider: "Reintersect", citationCount: 0, coverage: "complete", unavailableReason: null },
      { provider: "Reintersect", citationCount: 2, coverage: "partial", unavailableReason: null },
      { provider: "Web", citationCount: 1, coverage: "complete", unavailableReason: null },
    ],
    event: { id: "event-1" },
  },
};

const publicationServices = (count: number) => {
  const events: Array<{ event: string; properties: Record<string, unknown> | undefined }> = [];
  const findRun = vi.fn(() => Effect.succeed(run));
  const updatePrivate = vi.fn(() => Effect.succeed({ id: "run-1" }));
  const updateCurrent = vi.fn(() => Effect.succeed({ count }));
  const db = {
    teamMessageBoardPostDecisionRun: {
      updateMany: updateCurrent,
      findUniqueOrThrow: findRun,
    },
    teamMessageBoardPostDecisionRunPrivate: { update: updatePrivate },
  };
  const capture = vi.fn((event: string, properties?: Record<string, unknown>) =>
    Effect.sync(() => events.push({ event, properties })),
  );
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, db as never),
    Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
    AiObservabilityTestLayer,
  );

  return { capture, db, events, layer, updatePrivate, updateCurrent };
};

describe("decision run publication telemetry", () => {
  it.effect("reports call resource and citation counts in the published event", () => {
    const services = publicationServices(1);

    return publishCurrentDecisionRun({ decisionRunId: "run-1", failureCode: null }).pipe(
      Effect.provide(services.layer),
      Effect.tap(() => {
        expect(services.events).toHaveLength(1);
        expect(services.events[0]).toMatchObject({
          event: "decision_published",
          properties: {
            resource_count: 3,
            call_resource_count: 2,
            call_cited_count: 1,
            resource_cited_count: 2,
          },
        });
        expect(services.capture).toHaveBeenCalledOnce();
      }),
    );
  });

  it.effect("does not emit publication telemetry when the run is no longer current", () => {
    const services = publicationServices(0);

    return publishCurrentDecisionRun({ decisionRunId: "run-1", failureCode: null }).pipe(
      Effect.provide(services.layer),
      Effect.tap(() => {
        expect(services.updateCurrent).toHaveBeenCalledWith(
          expect.objectContaining({
            where: {
              id: "run-1",
              status: "publishing",
              post: { latestDecisionRunId: "run-1" },
            },
          }),
        );
        expect(
          services.db.teamMessageBoardPostDecisionRun.findUniqueOrThrow,
        ).not.toHaveBeenCalled();
        expect(services.events).toHaveLength(0);
        expect(services.capture).not.toHaveBeenCalled();
      }),
    );
  });
});
