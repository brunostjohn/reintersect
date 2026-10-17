/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ChatRow } from "@/components/chat/model/types";
import type { ChatExtrasRowData } from "./useChatExtrasState";
import { NO_ROW_INPUTS } from "@/components/chat/rows/rowInputs";
import { chatExtrasRowInputs } from "./chatExtrasRowInputs";

const message = (messageId: string) => ({ kind: "message", messageId }) as unknown as ChatRow;

const promises = [{ id: "promise-1" }];
const followUp = { id: "follow-up-1" };

const data = {
  promises: new Map([["with-promise", promises]]),
  followUps: new Map([["with-follow-up", followUp]]),
  now: 42,
} as unknown as ChatExtrasRowData;

describe("chatExtrasRowInputs", () => {
  it("returns no inputs for a message without extras, so the clock never reaches it", () => {
    expect(chatExtrasRowInputs(data, message("plain"))).toBe(NO_ROW_INPUTS);
  });

  it("returns the message's promises, follow-up and clock", () => {
    expect(chatExtrasRowInputs(data, message("with-promise"))).toEqual([promises, undefined, 42]);
    expect(chatExtrasRowInputs(data, message("with-follow-up"))).toEqual([undefined, followUp, 42]);
  });

  it("returns no inputs for rows that are not messages", () => {
    const anchor = { kind: "anchor", entryId: "entry-1" } as unknown as ChatRow;

    expect(chatExtrasRowInputs(data, anchor)).toBe(NO_ROW_INPUTS);
  });
});
