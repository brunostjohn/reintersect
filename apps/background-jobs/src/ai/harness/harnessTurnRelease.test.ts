import type { HarnessAgentSession } from "@reintersect/effect/ai";
import type { HarnessSandboxSession } from "@reintersect/effect/services";
import type { HarnessTurn } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Layer, Option, Stream } from "effect";
import { HarnessBackupScheduling } from "#services/harnessBackupScheduling";
import { HarnessSessions } from "#services/harnessSessions";
import {
  abortUnfinishedHarnessTurn,
  clearTransformations,
  releaseHarnessTurn,
} from "./harnessTurnRelease";

const DETACHED_STATE = {
  type: "resume-session",
  harnessId: "claude-code",
  specificationVersion: "harness-v1",
  data: { claudeSessionId: "claude-1" },
} as const;

const connectionFailure = new PrismaConnectionError({
  cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
    code: "P2024",
    clientVersion: "7",
  }),
  operation: "updateMany",
  model: "MemberAgentConversationHarnessSession",
});

interface ClearingSandboxOptions {
  readonly calls: Array<number>;
  readonly failures: number;
}

const clearingSandbox = ({ calls, failures }: ClearingSandboxOptions) =>
  ({
    session: {
      setRequestTransformations: () => {
        calls.push(calls.length + 1);

        return calls.length <= failures
          ? Promise.reject(new Error("The sandbox policy update failed."))
          : Promise.resolve();
      },
    },
  }) as unknown as HarnessSandboxSession;

interface FakeTurnOptions {
  readonly unfinished: boolean;
  readonly continued: Array<string>;
}

const fakeTurn = ({ unfinished, continued }: FakeTurnOptions) =>
  ({
    agent: {
      continueStream: () =>
        Effect.sync(() => continued.push("continue")).pipe(
          Effect.as({ fullStream: Stream.make({ type: "abort" }) }),
        ),
    },
    session: { hasUnfinishedTurn: () => unfinished },
  }) as unknown as Pick<HarnessTurn, "agent" | "session">;

describe("clearTransformations", () => {
  it.live("retries clearing the credential rules until the sandbox accepts it", () =>
    Effect.gen(function* () {
      const calls: Array<number> = [];

      yield* clearTransformations(clearingSandbox({ calls, failures: 2 }));

      expect(calls).toStrictEqual([1, 2, 3]);
    }),
  );

  it.live("gives up after a bounded number of attempts without failing the release", () =>
    Effect.gen(function* () {
      const calls: Array<number> = [];

      yield* clearTransformations(clearingSandbox({ calls, failures: 10 }));

      expect(calls).toStrictEqual([1, 2, 3, 4]);
    }),
  );
});

interface ReleaseFixtureOptions {
  readonly revokeFails?: boolean;
}

const releaseFixture = ({ revokeFails = false }: ReleaseFixtureOptions = {}) => {
  const calls: Array<string> = [];
  const revoked: Array<string> = [];

  const session = {
    hasUnfinishedTurn: () => false,
    detach: Effect.sync(() => {
      calls.push("detach");

      return DETACHED_STATE;
    }),
  } as unknown as HarnessAgentSession;

  const harnessSandbox = {
    session: {
      setRequestTransformations: () => {
        calls.push("clearTransformations");

        return Promise.resolve();
      },
    },
  } as unknown as HarnessSandboxSession;

  const layer = Layer.mergeAll(
    Layer.succeed(HarnessSessions, {
      saveResumeState: () => Effect.sync(() => calls.push("saveResumeState")),
      revokeRecallToken: (conversationId: string) =>
        revokeFails
          ? Effect.fail(connectionFailure)
          : Effect.sync(() => {
              calls.push("revokeRecallToken");
              revoked.push(conversationId);
            }),
    } as unknown as HarnessSessions),
    Layer.succeed(HarnessBackupScheduling, {
      scheduleBackup: () => Effect.sync(() => calls.push("scheduleBackup")),
    }),
  );

  const release = releaseHarnessTurn({
    session,
    harnessSandbox,
    conversationId: "conversation-1",
    streamId: "stream-1",
    previous: Option.none(),
  }).pipe(Effect.provide(layer));

  return { calls, release, revoked };
};

describe("releaseHarnessTurn", () => {
  it.effect("revokes the recall token once the sandbox rules are cleared", () => {
    const test = releaseFixture();

    return Effect.gen(function* () {
      yield* test.release;

      expect(test.calls).toStrictEqual([
        "detach",
        "saveResumeState",
        "clearTransformations",
        "revokeRecallToken",
        "scheduleBackup",
      ]);
      expect(test.revoked).toStrictEqual(["conversation-1"]);
    });
  });

  it.effect("still schedules the backup when the recall token cannot be revoked", () => {
    const test = releaseFixture({ revokeFails: true });

    return Effect.gen(function* () {
      yield* test.release;

      expect(test.calls).toStrictEqual([
        "detach",
        "saveResumeState",
        "clearTransformations",
        "scheduleBackup",
      ]);
      expect(test.revoked).toStrictEqual([]);
    });
  });
});

describe("abortUnfinishedHarnessTurn", () => {
  it.effect("aborts a turn left waiting for an answer before the session is released", () =>
    Effect.gen(function* () {
      const continued: Array<string> = [];

      yield* abortUnfinishedHarnessTurn({
        turn: fakeTurn({ unfinished: true, continued }),
        conversationId: "conversation-1",
      });

      expect(continued).toStrictEqual(["continue"]);
    }),
  );

  it.effect("leaves a finished turn alone", () =>
    Effect.gen(function* () {
      const continued: Array<string> = [];

      yield* abortUnfinishedHarnessTurn({
        turn: fakeTurn({ unfinished: false, continued }),
        conversationId: "conversation-1",
      });

      expect(continued).toStrictEqual([]);
    }),
  );
});
