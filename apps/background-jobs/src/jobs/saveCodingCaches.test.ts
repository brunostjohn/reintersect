import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingWorkspace } from "#services/codingWorkspace";
import { SaveCodingCaches } from "./saveCodingCaches";

interface FixtureOptions {
  readonly ongoingStreamId?: string | null;
  readonly sandboxState?: "Running" | "Stopping" | "Stopped" | null;
}

interface SavedCache {
  readonly repositoryId: string;
  readonly conversationId: string;
  readonly memberId: string;
}

const payload = {
  conversationId: "conversation",
  memberId: "member",
  orgId: "org",
  userId: "user",
};

const fixture = ({ ongoingStreamId = null, sandboxState = "Running" }: FixtureOptions = {}) => {
  const saved: SavedCache[] = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversation: {
        findUnique: () => Effect.succeed({ state: { ongoingStreamId } }),
      },
      memberAgentConversationCodingSandbox: {
        findUnique: () =>
          Effect.succeed(sandboxState === null ? null : { id: "sandbox", state: sandboxState }),
      },
      memberAgentConversationCodingRepository: {
        findMany: () =>
          Effect.succeed([{ githubRepositoryId: "123" }, { githubRepositoryId: "456" }]),
      },
    } as unknown as PrismaService),
    Layer.succeed(CodingWorkspace, {
      saveRepositoryCaches: (repositoryId: string) =>
        Effect.gen(function* () {
          const { memberId } = yield* CurrentUser;
          const { conversationId } = yield* CodingConversationContext;

          saved.push({ repositoryId, conversationId, memberId });
        }),
    } as unknown as CodingWorkspace),
  );

  return { saved, layer };
};

const run = (test: ReturnType<typeof fixture>) =>
  SaveCodingCaches.run(payload, Option.none()).pipe(Effect.provide(test.layer));

describe("SaveCodingCaches", () => {
  it.effect("saves every cacheable repository under the scheduling member's context", () =>
    Effect.gen(function* () {
      const test = fixture();

      yield* run(test);

      expect(test.saved).toStrictEqual([
        { repositoryId: "123", conversationId: "conversation", memberId: "member" },
        { repositoryId: "456", conversationId: "conversation", memberId: "member" },
      ]);
    }),
  );

  it.effect("leaves a running generation alone so its turn end reschedules the save", () =>
    Effect.gen(function* () {
      const test = fixture({ ongoingStreamId: "stream" });

      yield* run(test);

      expect(test.saved).toStrictEqual([]);
    }),
  );

  it.effect("skips a sandbox that is not running instead of waking it up", () =>
    Effect.gen(function* () {
      const stopping = fixture({ sandboxState: "Stopping" });
      const stopped = fixture({ sandboxState: "Stopped" });
      const missing = fixture({ sandboxState: null });

      yield* run(stopping);
      yield* run(stopped);
      yield* run(missing);

      expect(stopping.saved).toStrictEqual([]);
      expect(stopped.saved).toStrictEqual([]);
      expect(missing.saved).toStrictEqual([]);
    }),
  );
});
