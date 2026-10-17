/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ChatRow } from "@/components/chat/model/types";
import type { ChatRowLookups } from "./types";
import { chatRowLookupInputs, NO_ROW_INPUTS } from "./rowInputs";

const message = { kind: "message", messageId: "message-1" } as unknown as ChatRow;

const system = (event: Record<string, unknown>) =>
  ({ kind: "system", event }) as unknown as ChatRow;

const request = { status: "pending" };

const lookups: ChatRowLookups = {
  hasPublicLink: (messageId) => messageId === "message-1",
  moveRequest: () => ({ request: request as never, missing: false }),
  canAnswerMove: true,
  resolvingMove: (moveRequestId) => moveRequestId === "move-1",
  plannedCall: () => undefined,
  startingCall: false,
};

describe("chatRowLookupInputs", () => {
  it("returns no inputs without lookups", () => {
    expect(chatRowLookupInputs(message, undefined)).toBe(NO_ROW_INPUTS);
  });

  it("reads only the public link flag for a message", () => {
    expect(chatRowLookupInputs(message, lookups)).toEqual([true]);
  });

  it("reads the move request, answerability and resolving state for move rows", () => {
    expect(
      chatRowLookupInputs(system({ kind: "moveRequest", moveRequestId: "move-1" }), lookups),
    ).toEqual([request, false, true, true]);
  });

  it("reads the starting flag and planned call for call rows", () => {
    expect(chatRowLookupInputs(system({ kind: "call", callId: "call-1" }), lookups)).toEqual([
      false,
      undefined,
    ]);
  });

  it("returns no inputs for anchors and unsupported system rows", () => {
    const anchor = { kind: "anchor", entryId: "entry-1" } as unknown as ChatRow;

    expect(chatRowLookupInputs(anchor, lookups)).toBe(NO_ROW_INPUTS);
    expect(chatRowLookupInputs(system({ kind: "unsupported" }), lookups)).toBe(NO_ROW_INPUTS);
  });
});
