import { describe, expect, it } from "@effect/vitest";
import { promiseCheckPrompt } from "./checkPrompt.ts";
import { CHECK_MESSAGES, checkInput, SENT } from "./checkTestFixtures.ts";
import { ASK, PROMISE } from "./testFixtures.ts";

describe("promiseCheckPrompt", () => {
  it("states the promise and marks its own line, with every time in the owner's zone", () => {
    const prompt = promiseCheckPrompt(checkInput());

    expect(prompt).toContain("a direct conversation between two people");
    expect(prompt).toContain("Now: Fri 2026-10-16 15:00");
    expect(prompt).toContain("- made by Kai (mem_kai) to Ana (mem_ana)");
    expect(prompt).toContain('- stored as: "Send the contract to Ana"');
    expect(prompt).toContain("- due Fri 2026-10-16 17:00");
    expect(prompt).toContain("- said Mon 2026-10-12 10:01 in message m2");
    expect(prompt).toContain(
      "PROMISE [m2] Mon 2026-10-12 10:01 Kai (mem_kai): I'll send the contract by Friday",
    );
    expect(prompt).toContain(
      "\n[m4] Mon 2026-10-12 10:03 Ana (mem_ana): no need any more, found it",
    );
    expect(prompt).not.toContain("re-dated or reworded it, so");
    expect(prompt).not.toContain("left out here");
  });

  it("shows what is attached to a line", () => {
    const withFile = { ...SENT, attachments: [{ kind: "file" as const, name: "contract.pdf" }] };
    const prompt = promiseCheckPrompt(checkInput({ messages: [ASK, PROMISE, withFile] }));

    expect(prompt).toContain("sent, it's in your inbox [attached: file contract.pdf]");
  });

  it("says how many messages after the promise were left out, right after its line", () => {
    const prompt = promiseCheckPrompt(checkInput({ omitted: 12 }));
    const note = prompt.indexOf("(12 older messages said after the promise are left out here)");

    expect(note).toBeGreaterThan(prompt.indexOf("PROMISE [m2]"));
    expect(note).toBeLessThan(prompt.indexOf("\n[m3]"));
  });

  it("says when the owner already changed it, and when its line is not shown", () => {
    const prompt = promiseCheckPrompt(
      checkInput({
        source: "call",
        messages: CHECK_MESSAGES.slice(2),
        promise: { changed: true, messageId: null, dueAt: null },
      }),
    );

    expect(prompt).toContain("a call, followed by what was written after it");
    expect(prompt).toContain("- no due date");
    expect(prompt).toContain("- said Mon 2026-10-12 10:01\n");
    expect(prompt).toContain("its owner has already re-dated or reworded it");
    expect(prompt).toContain("Messages, oldest first:");
    expect(prompt).not.toContain("PROMISE [");
  });
});
