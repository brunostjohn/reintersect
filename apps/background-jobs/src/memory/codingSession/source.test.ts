import type { MemoryCodingSessionEvent } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { MEMORY_EVIDENCE_PART_MAX_CHARS } from "#memory/toolEvidenceText";
import { buildCodingSessionMemorySource, EVIDENCE_LABEL } from "./source";
import { CODING_SESSION_SELECT } from "./types";

const SESSION_ID = "coding-session-source-1";
const REPOSITORY_ID = "874311122";
const REPOSITORY_FULL_NAME = "reintersect/reintersect";
const CURRENT_DATE = "2026-09-17";
const OBSERVED_AT = new Date("2026-09-16T09:12:00.000Z");
const TOKEN = "ghp_7Kq2mZr8XvA4nT1bY6cW0dE5fG9hJ3kL2m";

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      MemoryRepositoryAccessAllowAll,
    ),
  ),
);

const event = (
  seq: number,
  role: MemoryCodingSessionEvent["role"],
  text: string,
): MemoryCodingSessionEvent => ({
  id: `${SESSION_ID}-event-${seq}`,
  seq,
  role,
  text,
  observedAt: new Date(OBSERVED_AT.getTime() + seq * 60_000),
});

const EVENTS = [
  event(1, "person", "pnpm test in packages/zero keeps failing on my machine."),
  event(
    2,
    "evidence",
    "[tool] RunCommand\n[command] pnpm --filter @reintersect/zero test\n[exit 1]",
  ),
  event(3, "agent", "They need the dev stack, so run them through pnpm stack exec."),
] as const;

const seedSession = (repositoryId: string | null) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.agentCodingSession.create({
      data: {
        id: SESSION_ID,
        organizationId: REINTERSECT_ORG_ID,
        memberId: BRUNO_MEMBER_ID,
        host: "claudeCode",
        hostSessionId: "host-session-1",
        repositoryId,
        repositoryFullName: repositoryId === null ? null : REPOSITORY_FULL_NAME,
        branch: "dev",
        lastEventAt: OBSERVED_AT,
      },
    });

    return yield* db.agentCodingSession.findUniqueOrThrow({
      where: { id: SESSION_ID },
      select: CODING_SESSION_SELECT,
    });
  });

describe("buildCodingSessionMemorySource", { timeout: 60_000 }, () => {
  it.effect(
    "renders the session as a coding_session source scoped to the member and the repository",
    () =>
      Effect.gen(function* () {
        const session = yield* seedSession(REPOSITORY_ID);

        const built = yield* buildCodingSessionMemorySource({
          currentDate: CURRENT_DATE,
          events: EVENTS,
          priorEvents: [],
          session,
        });

        expect(built.source.mode).toStrictEqual({
          personalExtraction: false,
          sourceKind: "coding_session",
        });
        expect(built.source.circles).toStrictEqual([]);
        expect(built.source.identities.circleIds).toStrictEqual([]);
        expect(built.source.repositories.map(({ label }) => label)).toStrictEqual([
          REPOSITORY_FULL_NAME,
        ]);
        expect(
          built.source.newMessages.map(({ context, evidenceFor, repositoryHandle, role }) => ({
            context,
            evidenceFor,
            repositoryHandle,
            role,
          })),
        ).toStrictEqual([
          { context: false, evidenceFor: null, repositoryHandle: null, role: "person" },
          { context: false, evidenceFor: "repository", repositoryHandle: "r1", role: "tool" },
          { context: false, evidenceFor: null, repositoryHandle: null, role: "agent" },
        ]);
        expect(built.source.newMessages.map(({ from }) => from)).toStrictEqual(["m1", null, null]);
        expect(built.source.identities.messageIds).toStrictEqual([
          {
            handle: "s1",
            authorMemberId: BRUNO_MEMBER_ID,
            kind: "codingSession",
            codingSessionId: SESSION_ID,
            eventId: `${SESSION_ID}-event-1`,
          },
          {
            handle: "s2",
            authorMemberId: null,
            kind: "codingSession",
            codingSessionId: SESSION_ID,
            eventId: `${SESSION_ID}-event-2`,
          },
          {
            handle: "s3",
            authorMemberId: null,
            kind: "codingSession",
            codingSessionId: SESSION_ID,
            eventId: `${SESSION_ID}-event-3`,
          },
        ]);
        expect(built.advanceToSeq).toBe(3);
        expect(built.evidenceParts).toBe(1);
        expect(built.repositoryCount).toBe(1);
        expect(built.truncated).toBe(false);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps command evidence out of the memories when the session has no repository", () =>
    Effect.gen(function* () {
      const session = yield* seedSession(null);

      const built = yield* buildCodingSessionMemorySource({
        currentDate: CURRENT_DATE,
        events: EVENTS,
        priorEvents: [],
        session,
      });

      expect(built.source.repositories).toStrictEqual([]);
      expect(built.source.newMessages[1]).toMatchObject({
        context: true,
        evidenceFor: null,
        repositoryHandle: null,
      });
      expect(built.evidenceParts).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("scrubs secret shapes, drops empty events and clips the prior tail", () =>
    Effect.gen(function* () {
      const session = yield* seedSession(REPOSITORY_ID);

      const built = yield* buildCodingSessionMemorySource({
        currentDate: CURRENT_DATE,
        events: [event(4, "person", `Use ${TOKEN} for the registry.`), event(5, "agent", "   ")],
        priorEvents: [event(1, "person", "We ship the search rewrite this month. ".repeat(20))],
        session,
      });

      expect(built.source.newMessages).toHaveLength(1);
      expect(built.source.newMessages[0]?.text).not.toContain(TOKEN);
      expect(built.source.priorMessages).toHaveLength(1);
      expect(built.source.priorMessages[0]?.text).toContain("[truncated]");
      expect(Array.map(built.source.priorMessages, ({ handle }) => handle)).toStrictEqual(["p1"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("bounds a long command result and keeps its head and its failing tail", () =>
    Effect.gen(function* () {
      const session = yield* seedSession(REPOSITORY_ID);
      const output = [
        "[tool] RunCommand",
        "[command] pnpm --filter @reintersect/zero test",
        "[exit 1]",
        "collecting the suite. ".repeat(1500),
        "Error: connect ECONNREFUSED",
      ].join("\n");

      const built = yield* buildCodingSessionMemorySource({
        currentDate: CURRENT_DATE,
        events: [event(8, "evidence", output)],
        priorEvents: [],
        session,
      });
      const rendered = built.source.newMessages[0]?.text ?? "";

      expect(rendered.length).toBeLessThanOrEqual(MEMORY_EVIDENCE_PART_MAX_CHARS);
      expect(rendered).toContain("[command] pnpm --filter @reintersect/zero test");
      expect(rendered).toContain("[truncated]");
      expect(rendered).toContain("Error: connect ECONNREFUSED");
      expect(built.truncated).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("labels an unlabelled command result as evidence and leaves a short one alone", () =>
    Effect.gen(function* () {
      const session = yield* seedSession(REPOSITORY_ID);

      const built = yield* buildCodingSessionMemorySource({
        currentDate: CURRENT_DATE,
        events: [
          event(9, "evidence", "ELIFECYCLE Command failed with exit code 1."),
          event(10, "evidence", "[tool] RunCommand\n[exit 0]"),
          event(11, "person", "Sort it out."),
        ],
        priorEvents: [],
        session,
      });

      expect(Array.map(built.source.newMessages, ({ text }) => text)).toStrictEqual([
        `${EVIDENCE_LABEL}\nELIFECYCLE Command failed with exit code 1.`,
        "[tool] RunCommand\n[exit 0]",
        "Sort it out.",
      ]);
      expect(built.evidenceParts).toBe(2);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stops the cursor at the last kept event when the window truncates", () =>
    Effect.gen(function* () {
      const session = yield* seedSession(REPOSITORY_ID);
      const long = "We ship the search rewrite this month. ".repeat(1200);

      const built = yield* buildCodingSessionMemorySource({
        currentDate: CURRENT_DATE,
        events: [event(6, "person", long), event(7, "person", long)],
        priorEvents: [],
        session,
      });

      expect(built.truncated).toBe(true);
      expect(built.advanceToSeq).toBe(6);
      expect(built.source.newMessages).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );
});
