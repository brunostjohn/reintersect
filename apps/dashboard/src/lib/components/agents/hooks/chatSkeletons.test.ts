import { describe, expect, it } from "vitest";
import { chatSkeletons } from "./chatSkeletons";

describe("chatSkeletons", () => {
  it("keeps only the id and role of user and assistant rows", () => {
    const userRow = { userMessage: { id: "u1", content: { type: "doc", content: [] } } };

    expect(
      chatSkeletons([
        userRow,
        { assistantMessage: { id: "a1" } },
        {},
        { userMessage: null, assistantMessage: { id: "a2" } },
      ]),
    ).toStrictEqual([
      { id: "u1", role: "user", parts: [] },
      { id: "a1", role: "assistant", parts: [] },
      { id: "a2", role: "assistant", parts: [] },
    ]);
  });

  it("builds fresh objects that survive a structured clone", () => {
    const [first] = chatSkeletons([{ assistantMessage: { id: "a1" } }]);
    const [second] = chatSkeletons([{ assistantMessage: { id: "a1" } }]);

    expect(first).not.toBe(second);
    expect(structuredClone(first)).toStrictEqual(first);
  });
});
