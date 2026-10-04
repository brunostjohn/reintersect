import type { ChatImportRow } from "$lib/components/chatImport/types";
import { describe, expect, it } from "vitest";
import { stepHeading } from "./stepCopy";

describe("stepHeading", () => {
  const row = { sourceWorkspaceName: "Acme", personCount: 3 } as ChatImportRow;

  it("counts the people while someone still needs an invite", () => {
    expect(
      stepHeading({ step: "people", row, everyoneHere: false, reviewing: false }).description,
    ).toBe("3 people from Acme. Guests stay unchecked until you pick them.");
  });

  it("drops the guest hint once everyone is a member", () => {
    expect(
      stepHeading({ step: "people", row, everyoneHere: true, reviewing: false }).description,
    ).toBe("Everyone from Acme is already in this workspace.");
  });

  it("describes a step already done when the step is revisited", () => {
    expect(stepHeading({ step: "circles", row, everyoneHere: false, reviewing: true })).toEqual({
      title: "Choose your circles",
      description: "Your circles are set up. Change them any time in each circle's settings.",
    });
  });

  it("says the choices are saved while the circles are still being created", () => {
    expect(
      stepHeading({
        step: "circles",
        row: { ...row, circlesStatus: "running" },
        everyoneHere: false,
        reviewing: true,
      }).description,
    ).toBe("Your circle choices are saved.");
  });

  it("says you continue once the circles exist when creating them failed", () => {
    expect(
      stepHeading({
        step: "circles",
        row: { ...row, circlesStatus: "failed" },
        everyoneHere: false,
        reviewing: true,
      }).description,
    ).toBe("You can continue once your circles are created.");
  });

  it("keeps the export heading while reviewing", () => {
    expect(stepHeading({ step: "export", row, everyoneHere: false, reviewing: true }).title).toBe(
      "Now bring your message history",
    );
  });
});
