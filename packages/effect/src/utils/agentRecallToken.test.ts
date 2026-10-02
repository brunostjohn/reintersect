import { createHash } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Redacted } from "effect";
import {
  AGENT_RECALL_TOKEN_PREFIX,
  agentRecallTokenHash,
  newAgentRecallToken,
} from "./agentRecallToken";

describe("newAgentRecallToken", () => {
  it.effect("mints a prefixed base64url token from 32 random bytes", () =>
    Effect.gen(function* () {
      const token = Redacted.value(yield* newAgentRecallToken);

      expect(token.startsWith(AGENT_RECALL_TOKEN_PREFIX)).toBe(true);
      expect(token.slice(AGENT_RECALL_TOKEN_PREFIX.length)).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    }),
  );

  it.effect("mints a fresh token each run and keeps it out of its string form", () =>
    Effect.gen(function* () {
      const first = yield* newAgentRecallToken;
      const second = yield* newAgentRecallToken;

      expect(Redacted.value(second)).not.toBe(Redacted.value(first));
      expect(String(first)).not.toContain(AGENT_RECALL_TOKEN_PREFIX);
    }),
  );
});

describe("agentRecallTokenHash", () => {
  it("is the lowercase hex SHA-256 of the whole token", () => {
    const token = `${AGENT_RECALL_TOKEN_PREFIX}fixed-token-for-tests`;

    expect(agentRecallTokenHash(token)).toMatch(/^[0-9a-f]{64}$/u);
    expect(agentRecallTokenHash(token)).toBe(createHash("sha256").update(token).digest("hex"));
  });

  it("differs per token", () => {
    expect(agentRecallTokenHash(`${AGENT_RECALL_TOKEN_PREFIX}a`)).not.toBe(
      agentRecallTokenHash(`${AGENT_RECALL_TOKEN_PREFIX}b`),
    );
  });
});
