import type { JsonRpcMessage } from "#mcp/types";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { decodeSessionId, encodeSessionId, MCP_SESSION_HEADER } from "@posthog/mcp";
import { Effect, Option } from "effect";
import { resolveSession } from "#mcp/utils/session";

const initialize: JsonRpcMessage = {
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    clientInfo: { name: "claude-code", version: "2.1.0" },
  },
};

const resolveWith = (messages: ReadonlyArray<JsonRpcMessage>, headers: Record<string, string>) =>
  resolveSession(messages).pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(new Request("http://localhost/mcp", { method: "POST", headers })),
    ),
  );

describe("resolveSession", () => {
  it.effect("mints a session token carrying the client identity on initialize", () =>
    Effect.gen(function* () {
      const session = yield* resolveWith([initialize], {});

      expect(Option.isSome(session)).toBe(true);

      const minted = Option.getOrThrow(session);

      expect(minted.minted).toBe(true);
      expect(minted.clientName).toBe("claude-code");
      expect(minted.clientVersion).toBe("2.1.0");
      expect(decodeSessionId(minted.token)).toMatchObject({
        sessionId: minted.sessionId,
        clientName: "claude-code",
        clientVersion: "2.1.0",
        protocolVersion: "2025-06-18",
      });
    }),
  );

  it.effect("reuses the identity the client replays on later requests", () =>
    Effect.gen(function* () {
      const token = encodeSessionId({
        sessionId: "ses_carried",
        clientName: "claude-code",
        clientVersion: "2.1.0",
      });

      const session = yield* resolveWith([{ id: 2, method: "tools/call" }], {
        [MCP_SESSION_HEADER]: token,
      });

      expect(Option.getOrThrow(session)).toMatchObject({
        token,
        sessionId: "ses_carried",
        clientName: "claude-code",
        clientVersion: "2.1.0",
        minted: false,
      });
    }),
  );

  it.effect("ignores session headers it did not mint", () =>
    Effect.gen(function* () {
      const session = yield* resolveWith([{ id: 3, method: "tools/list" }], {
        [MCP_SESSION_HEADER]: "3f7c1b6e-not-our-token",
      });

      expect(Option.isNone(session)).toBe(true);
    }),
  );

  it.effect("has no session for requests outside the handshake", () =>
    Effect.gen(function* () {
      const session = yield* resolveWith([{ id: 4, method: "tools/call" }], {});

      expect(Option.isNone(session)).toBe(true);
    }),
  );
});
