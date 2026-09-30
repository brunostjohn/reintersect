import { describe, expect, it } from "@effect/vitest";
import {
  buildCallAgendaCheckPrompt,
  CALL_AGENDA_CHECK_COVERED,
  CALL_AGENDA_CHECK_INSTRUCTIONS,
  CALL_AGENDA_CHECK_NONE,
  CALL_AGENDA_CHECK_PROMPT_VERSION,
} from "./callAgendaCheck";

describe("buildCallAgendaCheckPrompt", () => {
  it("lists the items by id and the lines by speaker, one line each", () => {
    expect(
      buildCallAgendaCheckPrompt({
        items: [
          { id: "i1", text: "Who owns the\nbilling migration?" },
          { id: "i2", text: "Do we need legal review?" },
        ],
        lines: [
          { name: "Bruno", text: "Grace owns\tthe billing migration now." },
          { name: "Grace", text: "Yes, that's me." },
        ],
      }),
    ).toBe(
      [
        CALL_AGENDA_CHECK_INSTRUCTIONS,
        "Items:\n- i1: Who owns the billing migration?\n- i2: Do we need legal review?",
        "Lines:\n- Bruno: Grace owns the billing migration now.\n- Grace: Yes, that's me.",
      ].join("\n\n"),
    );
  });

  it("names the answer grammar and the decline token and caps each line", () => {
    const prompt = buildCallAgendaCheckPrompt({
      items: [{ id: "i1", text: "x".repeat(600) }],
      lines: [],
    });

    expect(CALL_AGENDA_CHECK_PROMPT_VERSION).toBe("2026-09-28.1");
    expect(prompt).toContain(`${CALL_AGENDA_CHECK_COVERED} <id> | <quote>`);
    expect(prompt).toContain(`reply with exactly ${CALL_AGENDA_CHECK_NONE}.`);
    expect(prompt).toContain(`- i1: ${"x".repeat(400)}\n`);
    expect(prompt).not.toContain("x".repeat(401));
  });
});
