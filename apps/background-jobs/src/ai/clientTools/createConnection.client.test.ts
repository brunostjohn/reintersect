import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  CreateConnectionInput,
  CreateConnectionResult,
  cancelledConnection,
  connectionTargetOf,
} from "./createConnection.client";

const decodeInput = Schema.decodeUnknownEither(CreateConnectionInput);

describe("createConnection input", () => {
  it("accepts an app connection and an MCP connection with a scope", () => {
    expect(Either.isRight(decodeInput({ toolkitSlug: "linear", purpose: "file the bug" }))).toBe(
      true,
    );
    expect(
      Either.isRight(
        decodeInput({ connectorId: "connector-1", scope: "issues:write", purpose: "assign it" }),
      ),
    ).toBe(true);
  });

  it("rejects both targets, neither target, or a scope without a connector", () => {
    expect(
      Either.isLeft(
        decodeInput({ toolkitSlug: "linear", connectorId: "connector-1", purpose: "file it" }),
      ),
    ).toBe(true);
    expect(Either.isLeft(decodeInput({ purpose: "file it" }))).toBe(true);
    expect(
      Either.isLeft(decodeInput({ toolkitSlug: "linear", scope: "issues:write", purpose: "x" })),
    ).toBe(true);
  });
});

describe("connection targets", () => {
  it("names the MCP connector and scope for the connect card", () => {
    expect(
      connectionTargetOf({
        connectorId: "connector-1",
        scope: "issues:write",
      }),
    ).toEqual({ kind: "mcp", connectorId: "connector-1", scope: "issues:write" });
    expect(connectionTargetOf({ toolkitSlug: "linear" })).toEqual({
      kind: "app",
      toolkitSlug: "linear",
    });
  });

  it("cancels each arm with a result the model can read", () => {
    const mcp = cancelledConnection({ connectorId: "connector-1", purpose: "assign it" });
    const app = cancelledConnection({ toolkitSlug: "linear", purpose: "file it" });

    expect(mcp).toEqual({ connectorId: "connector-1", outcome: "cancelled" });
    expect(app).toEqual({ toolkitSlug: "linear", outcome: "cancelled" });
    expect(Either.isRight(Schema.decodeUnknownEither(CreateConnectionResult)(mcp))).toBe(true);
  });
});
