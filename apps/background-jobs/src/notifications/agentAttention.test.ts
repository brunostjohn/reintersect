import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  foldAssistantTranscript,
  summarizeTranscript,
} from "@reintersect/database/agentTranscript";
import { Composio, RedisClientService } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { describePendingTool, loadPendingAttention } from "#notifications/agentAttention";

const CONVERSATION_ID = "conversation-1";

const mcpConnectPart = (input: Record<string, string>) => ({
  type: "tool-createConnection",
  toolCallId: "call-1",
  state: "input-available",
  input,
});

const summaryOf = (part: unknown) =>
  summarizeTranscript({ fold: foldAssistantTranscript([part] as ReadonlyArray<TranscriptPart>) });

interface PrismaLayerOptions {
  readonly connector?: { name: string } | null;
  readonly part?: unknown;
}

const makePrismaLayer = ({ connector = { name: "Linear" }, part }: PrismaLayerOptions = {}) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: {
      findFirst: () =>
        Effect.succeed({
          memberId: "owner-1",
          organizationId: "org-1",
          title: "Triage",
          state: { ongoingStreamId: null },
        }),
    },
    memberAgentConversationEvent: {
      findFirst: () =>
        Effect.succeed({
          assistantMessage: { transcriptSummary: summaryOf(part), triggeredById: null },
        }),
    },
    mcpConnector: { findFirst: () => Effect.succeed(connector) },
  } as never);

const makeDescribeLayer = (options: PrismaLayerOptions = {}) =>
  Layer.mergeAll(
    makePrismaLayer(options),
    Layer.succeed(Composio, {} as never),
    Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
    Layer.succeed(RedisClientService, {} as never),
  );

describe("agent attention for MCP connect cards", () => {
  it.effect("decodes a pending connect card that names a connector", () =>
    Effect.gen(function* () {
      const pending = yield* loadPendingAttention(CONVERSATION_ID);

      expect(Option.map(pending, ({ part }) => part)).toEqual(
        Option.some({
          type: "tool-createConnection",
          input: { connectorId: "connector-1", purpose: "file the bug you described" },
        }),
      );
    }).pipe(
      Effect.provide(
        makePrismaLayer({
          part: mcpConnectPart({
            connectorId: "connector-1",
            purpose: "file the bug you described",
          }),
        }),
      ),
    ),
  );

  it.effect("names the connector and says what the access is for", () =>
    Effect.gen(function* () {
      const described = yield* describePendingTool(
        {
          type: "tool-createConnection",
          input: { connectorId: "connector-1", purpose: "file the bug you described" },
        },
        "Your",
      );

      expect(described).toEqual({
        reason: "authorization",
        subject: "Your agent needs access to Linear.",
        body: "To file the bug you described.",
      });
    }).pipe(Effect.provide(makeDescribeLayer())),
  );

  it.effect("asks for more access when the card carries a missing scope", () =>
    Effect.gen(function* () {
      const described = yield* describePendingTool(
        {
          type: "tool-createConnection",
          input: { connectorId: "connector-1", scope: "issues:write", purpose: "close the issue" },
        },
        "Bruno's",
      );

      expect(described.subject).toBe("Bruno's agent needs more access to Linear.");
    }).pipe(Effect.provide(makeDescribeLayer())),
  );

  it.effect("still notifies when the connector is gone", () =>
    Effect.gen(function* () {
      const described = yield* describePendingTool(
        {
          type: "tool-createConnection",
          input: { connectorId: "connector-1", purpose: "close the issue" },
        },
        "Your",
      );

      expect(described.subject).toBe("Your agent needs access to an app.");
    }).pipe(Effect.provide(makeDescribeLayer({ connector: null }))),
  );
});
