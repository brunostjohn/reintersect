import { createHash, randomBytes } from "node:crypto";
import { Effect, Redacted } from "effect";

export const AGENT_RECALL_TOKEN_PREFIX = "reirecall_";

export const newAgentRecallToken = Effect.sync(() =>
  Redacted.make(`${AGENT_RECALL_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`),
);

export const agentRecallTokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
