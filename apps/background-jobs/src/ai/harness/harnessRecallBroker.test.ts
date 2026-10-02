import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { HarnessSandboxSession } from "@reintersect/effect/services";
import type { IssueHarnessRecallTokenOptions } from "#services/harnessSessionTypes";
import { createHash } from "node:crypto";
import { isSandboxCredentialPlaceholder } from "@ai-sdk/harness/utils";
import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  AGENT_RECALL_TOKEN_PREFIX,
  agentRecallTokenHash,
  backendUrl,
} from "@reintersect/effect/utils";
import { Effect, Layer, Record, TestClock } from "effect";
import { HarnessSessions } from "#services/harnessSessions";
import { brokerRecallToken, recallEnvironment, recallPlaceholder } from "./harnessRecallBroker";

const HARNESS_SESSION_ID = "harness-session-1";
const CONVERSATION_ID = "conversation-1";
const MEMBER_ID = "member-1";
const TURN_STARTED_AT = Date.parse("2026-10-01T09:00:00.000Z");
const TOKEN_EXPIRES_AT = new Date(Date.parse("2026-10-01T13:10:00.000Z"));

const connectionFailure = new PrismaConnectionError({
  cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
    code: "P2024",
    clientVersion: "7",
  }),
  operation: "updateMany",
  model: "MemberAgentConversationHarnessSession",
});

interface BrokerFixtureOptions {
  readonly installFails?: boolean;
  readonly issueFails?: boolean;
}

const brokerFixture = ({ installFails = false, issueFails = false }: BrokerFixtureOptions = {}) => {
  const issued: Array<IssueHarnessRecallTokenOptions> = [];
  const installed: Array<ReadonlyArray<HarnessV1RequestTransformation>> = [];

  const harnessSandbox = {
    session: {
      addRequestTransformations: (
        transformations: ReadonlyArray<HarnessV1RequestTransformation>,
      ) => {
        installed.push(transformations);

        return installFails
          ? Promise.reject(new Error("The sandbox policy update failed."))
          : Promise.resolve();
      },
    },
  } as unknown as HarnessSandboxSession;

  const layer = Layer.succeed(HarnessSessions, {
    issueRecallToken: (options: IssueHarnessRecallTokenOptions) =>
      issueFails
        ? Effect.fail(connectionFailure)
        : Effect.sync(() => {
            issued.push(options);
          }),
  } as unknown as HarnessSessions);

  const broker = brokerRecallToken({
    harnessSandbox,
    conversationId: CONVERSATION_ID,
    memberId: MEMBER_ID,
    harnessSessionId: HARNESS_SESSION_ID,
  }).pipe(Effect.provide(layer));

  return { broker, installed, issued };
};

describe("recallPlaceholder", () => {
  it("is a valid sandbox credential placeholder that stays stable for a harness session", () => {
    const placeholder = recallPlaceholder(HARNESS_SESSION_ID);

    expect(isSandboxCredentialPlaceholder(placeholder)).toBe(true);
    expect(placeholder).toBe(recallPlaceholder(HARNESS_SESSION_ID));
    expect(placeholder).toBe(
      `aisdkhc_${createHash("sha256").update("reintersect-recall:harness-session-1").digest("base64url")}`,
    );
    expect(recallPlaceholder("harness-session-2")).not.toBe(placeholder);
  });
});

describe("recallEnvironment", () => {
  it("points the memory hooks at the backend with the placeholder as their key", () => {
    const environment = recallEnvironment(HARNESS_SESSION_ID);

    expect(environment).toStrictEqual({
      REINTERSECT_AGENT_RECALL_ONLY: "1",
      REINTERSECT_API_URL: backendUrl.replace(/\/+$/u, ""),
      REINTERSECT_API_KEY: recallPlaceholder(HARNESS_SESSION_ID),
      REINTERSECT_AGENT_HOME: "/reintersect/.reintersect-harness/memory",
    });
    expect(environment.REINTERSECT_API_URL.endsWith("/")).toBe(false);
  });
});

describe("brokerRecallToken", () => {
  it.effect(
    "stores the token's hash and installs one rule that swaps the placeholder for it",
    () => {
      const test = brokerFixture();

      return Effect.gen(function* () {
        yield* TestClock.setTime(TURN_STARTED_AT);

        const placeholder = yield* test.broker;

        const [rules] = test.installed;
        const [rule] = rules ?? [];
        const token = (rule?.transform.headers.authorization ?? "").replace(/^Bearer /u, "");

        expect(placeholder).toBe(recallPlaceholder(HARNESS_SESSION_ID));
        expect(test.installed).toHaveLength(1);
        expect(rules).toHaveLength(1);
        expect(token.startsWith(AGENT_RECALL_TOKEN_PREFIX)).toBe(true);
        expect(rule).toStrictEqual({
          match: {
            host: new URL(backendUrl).hostname,
            path: { startsWith: "/mcp" },
            headers: [
              { key: { exact: "authorization" }, value: { exact: `Bearer ${placeholder}` } },
            ],
          },
          transform: { headers: { authorization: `Bearer ${token}` } },
        });
        expect(test.issued).toStrictEqual([
          {
            conversationId: CONVERSATION_ID,
            memberId: MEMBER_ID,
            tokenHash: agentRecallTokenHash(token),
            expiresAt: TOKEN_EXPIRES_AT,
          },
        ]);
        expect(test.issued[0]?.tokenHash).not.toBe(token);
        expect(Record.values(recallEnvironment(HARNESS_SESSION_ID))).not.toContain(token);
      });
    },
  );

  it.effect("mints a different token for every turn of the same session", () => {
    const first = brokerFixture();
    const second = brokerFixture();

    return Effect.gen(function* () {
      yield* first.broker;
      yield* second.broker;

      expect(first.issued[0]?.tokenHash).not.toBe(second.issued[0]?.tokenHash);
    });
  });

  it.effect("keeps the turn going when the sandbox rejects the recall rule", () => {
    const test = brokerFixture({ installFails: true });

    return Effect.gen(function* () {
      const placeholder = yield* test.broker;

      expect(placeholder).toBe(recallPlaceholder(HARNESS_SESSION_ID));
      expect(test.installed).toHaveLength(1);
      expect(test.issued).toHaveLength(1);
    });
  });

  it.effect("installs no rule when the token could not be stored", () => {
    const test = brokerFixture({ issueFails: true });

    return Effect.gen(function* () {
      const placeholder = yield* test.broker;

      expect(placeholder).toBe(recallPlaceholder(HARNESS_SESSION_ID));
      expect(test.installed).toStrictEqual([]);
    });
  });
});
