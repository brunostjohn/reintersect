/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentEvent } from "./types";
import { buildAgentMessageView } from "./messageProgress";

const event = (fields: Partial<AgentEvent> & Pick<AgentEvent, "id" | "sortPath">) =>
  fields as AgentEvent;

it("treats replies known only through segment events as persisted", () => {
  const view = buildAgentMessageView({
    events: [
      event({
        id: "event-2",
        sortPath: "0002",
        parentId: "event-1",
        assistantSegment: { assistantMessageId: "assistant-1" } as AgentEvent["assistantSegment"],
      }),
    ],
    targetPage: [event({ id: "event-2", sortPath: "0002" })],
    targetEvent: undefined,
    liveMessages: [
      { id: "assistant-1", role: "assistant", parts: [] },
      { id: "assistant-2", role: "assistant", parts: [] },
    ] as AgentUIMessage[],
  });

  expect(view.chronologicalEvents.map(({ id }) => id)).toEqual(["event-2"]);
  expect(view.liveOnlyMessages.map(({ id }) => id)).toEqual(["assistant-2"]);
});
