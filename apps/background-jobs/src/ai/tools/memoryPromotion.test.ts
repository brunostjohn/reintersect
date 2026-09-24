import { describe, expect, it } from "vitest";
import {
  namesPerson,
  promotableOffer,
  sharedShapedMemory,
  statesPersonStanding,
} from "./memoryPromotion";

describe("sharedShapedMemory", () => {
  it("takes a role, an ownership, a maintenance or an on-call fact", () => {
    const facts = [
      { kind: "decision", text: "Bruno St John owns billing for Reintersect." },
      { kind: "knowledge", text: "Fabia maintains the release runbook." },
      { kind: "profile", text: "Austin is on call for the payments service this week." },
      { kind: "knowledge", text: "Fabia reviews every migration before it lands." },
      { kind: "decision", text: "The team decided to ship from the dev branch." },
      { kind: "knowledge", text: "The deploy always runs from dev." },
    ] as const;

    expect(facts.filter((fact) => !sharedShapedMemory(fact))).toStrictEqual([]);
  });

  it("leaves a plain preference, a commitment and a personal fact alone", () => {
    const facts = [
      { kind: "preference", text: "Bruno wants short answers with the code first." },
      { kind: "commitment", text: "Bruno owns the pricing deck by 19 September 2026." },
      { kind: "personal", text: "Bruno is allergic to hazelnuts." },
      { kind: "knowledge", text: "Hazelnut season starts in September." },
      { kind: "work_state", text: "Bruno owns the billing rewrite this sprint." },
    ] as const;

    expect(facts.filter(sharedShapedMemory)).toStrictEqual([]);
  });
});

describe("statesPersonStanding", () => {
  it("reads a person's standing in the team and nothing else", () => {
    expect(statesPersonStanding({ kind: "decision", text: "Bruno St John owns billing." })).toBe(
      true,
    );
    expect(
      statesPersonStanding({ kind: "work_state", text: "Bruno leads the mobile app work." }),
    ).toBe(true);
    expect(
      statesPersonStanding({ kind: "knowledge", text: "The invoice batch starts at 3am UTC." }),
    ).toBe(false);
    expect(statesPersonStanding({ kind: "preference", text: "Bruno owns the pricing deck." })).toBe(
      false,
    );
  });
});

describe("namesPerson", () => {
  it("matches the full name and the first name, and nobody else", () => {
    expect(namesPerson("Bruno St John owns billing.", "Bruno St John")).toBe(true);
    expect(namesPerson("Bruno owns billing.", "Bruno St John")).toBe(true);
    expect(namesPerson("Fabia Bright owns billing.", "Bruno St John")).toBe(false);
    expect(namesPerson("Brunos own billing.", "Bruno St John")).toBe(false);
    expect(namesPerson("Bruno owns billing.", "   ")).toBe(false);
  });
});

describe("promotableOffer", () => {
  it("suggests the one Circle they are in, and the workspace otherwise", () => {
    const one = promotableOffer({ circles: [{ id: "c1", name: "Frens" }], memoryId: "memory-1" });
    const many = promotableOffer({
      circles: [
        { id: "c1", name: "Frens" },
        { id: "c2", name: "All Hands" },
      ],
      memoryId: "memory-1",
    });
    const none = promotableOffer({ circles: [], memoryId: "memory-1" });

    expect(one.suggestedScope).toBe("circle");
    expect(many.suggestedScope).toBe("workspace");
    expect(none).toStrictEqual({
      memoryId: "memory-1",
      suggestedScope: "workspace",
      circles: [],
    });
  });
});
