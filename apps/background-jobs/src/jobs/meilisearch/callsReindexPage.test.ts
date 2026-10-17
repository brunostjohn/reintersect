import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { loadLiveCallDocumentIds, makeCallDocumentsPageLoader } from "./callsReindexPage";
import { CALL_MIRROR_ROW, CALL_ROW, CALL_SEGMENTS } from "./callTranscriptFixtures";

const testLayer = (
  calls: ReadonlyArray<typeof CALL_ROW>,
  chatCalls: ReadonlyArray<{ readonly callId: string }> = [{ callId: "call-1" }],
  mirrors: ReadonlyArray<typeof CALL_MIRROR_ROW> = [],
) => {
  const findCalls = vi.fn(() => Effect.succeed(calls));
  const findChatMessages = vi.fn(() => Effect.succeed(chatCalls));
  const findMirrors = vi.fn(() => Effect.succeed(mirrors));

  return {
    findCalls,
    findChatMessages,
    findMirrors,
    layer: Layer.mergeAll(
      Layer.succeed(PrismaService, {
        call: { findMany: findCalls },
        callChatMessage: { findMany: findChatMessages },
        callTranscriptSegment: { findMany: vi.fn(() => Effect.succeed(CALL_SEGMENTS)) },
        connectCallMirror: { findMany: findMirrors },
      } as never),
      PosthogTestLayer,
    ),
  };
};

describe("makeCallDocumentsPageLoader", () => {
  it.effect("indexes every document of each ended call", () => {
    const { findCalls, layer } = testLayer([CALL_ROW]);

    return Effect.gen(function* () {
      const loadPage = yield* makeCallDocumentsPageLoader();

      const page = yield* loadPage(Option.none());

      expect(page.documents.map(({ id }) => id)).toStrictEqual([
        "call_call-1",
        "callturn_call-1_0",
        "callturn_call-1_2",
        "callturn_call-1_3",
        "callchat_chat-1",
        "callsum_call-1_overview_0",
        "callsum_call-1_agreement_0",
      ]);
      expect(page.nextCursor).toStrictEqual(Option.some("mirror:"));
      expect(findCalls).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: "ended",
            processingStatus: { in: ["ready", "skipped"] },
            recapDeletedAt: null,
          },
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps reading calls while a page is full", () => {
    const { layer } = testLayer(
      Array.from({ length: 20 }, (_, index) => ({ ...CALL_ROW, id: `call-${index + 1}` })),
    );

    return Effect.gen(function* () {
      const loadPage = yield* makeCallDocumentsPageLoader();

      const page = yield* loadPage(Option.some("call-0"));

      expect(page.nextCursor).toStrictEqual(Option.some("call-20"));
    }).pipe(Effect.provide(layer));
  });

  it.effect("indexes the ended mirrors of calls from connected workspaces after the calls", () => {
    const { findCalls, findMirrors, layer } = testLayer([], [], [CALL_MIRROR_ROW]);

    return Effect.gen(function* () {
      const loadPage = yield* makeCallDocumentsPageLoader();

      const page = yield* loadPage(Option.some("mirror:"));

      expect(page.documents.map(({ id }) => id)).toStrictEqual(["callmirror_mirror-1"]);
      expect(page.nextCursor).toStrictEqual(Option.none());
      expect(findCalls).not.toHaveBeenCalled();
      expect(findMirrors).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: "ended",
            processingStatus: { in: ["ready", "skipped"] },
            recapDeletedAt: null,
          },
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps reading mirrors after the last one of a full page", () => {
    const { findMirrors, layer } = testLayer(
      [],
      [],
      Array.from({ length: 20 }, (_, index) => ({ ...CALL_MIRROR_ROW, id: `mirror-${index + 1}` })),
    );

    return Effect.gen(function* () {
      const loadPage = yield* makeCallDocumentsPageLoader();

      const page = yield* loadPage(Option.some("mirror:mirror-0"));

      expect(page.nextCursor).toStrictEqual(Option.some("mirror:mirror-20"));
      expect(findMirrors).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: { gt: "mirror-0" } }) }),
      );
    }).pipe(Effect.provide(layer));
  });
});

describe("loadLiveCallDocumentIds", () => {
  it.effect("keeps the documents a fresh build of their call still produces", () => {
    const { findCalls, findChatMessages, layer } = testLayer([CALL_ROW]);

    return Effect.gen(function* () {
      const live = yield* loadLiveCallDocumentIds([
        "call_call-1",
        "callturn_call-1_0",
        "callturn_call-1_1",
        "callturn_call-1_0_p1",
        "callsum_call-1_overview_0",
        "callsum_call-1_agreement_1",
        "callchat_chat-1",
        "callchat_chat-1_p1",
        "callturn_call-2_0",
      ]);

      expect(live).toStrictEqual([
        "call_call-1",
        "callturn_call-1_0",
        "callsum_call-1_overview_0",
        "callchat_chat-1",
      ]);
      expect(findChatMessages).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ["chat-1"] } } }),
      );
      expect(findCalls).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { in: ["call-1", "call-2"] } }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps a mirror's document while the mirror is still indexable", () => {
    const { findCalls, findMirrors, layer } = testLayer([], [], [CALL_MIRROR_ROW]);

    return Effect.gen(function* () {
      const live = yield* loadLiveCallDocumentIds([
        "callmirror_mirror-1",
        "callmirror_mirror-gone",
        "agent_message-1",
      ]);

      expect(live).toStrictEqual(["callmirror_mirror-1"]);
      expect(findCalls).not.toHaveBeenCalled();
      expect(findMirrors).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: { in: ["mirror-1", "mirror-gone"] } }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("reads no call when no document belongs to one", () => {
    const { findCalls, layer } = testLayer([CALL_ROW], []);

    return Effect.gen(function* () {
      expect(yield* loadLiveCallDocumentIds(["agent_message-1"])).toStrictEqual([]);
      expect(findCalls).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});
