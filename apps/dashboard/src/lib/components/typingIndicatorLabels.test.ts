import { describe, expect, it } from "vitest";
import { fitTypingLabel, typingLabels } from "./typingIndicatorLabels";

const bruno = { firstName: "Bruno", lastName: "Silva", fullName: "Bruno Silva" };
const fabia = { firstName: "Fabia", lastName: "Chen", fullName: "Fabia Chen" };
const maya = { firstName: "Maya", lastName: "Okafor", fullName: "Maya Okafor" };
const theo = { firstName: "Theo", lastName: "Grant", fullName: "Theo Grant" };
const agent = { firstName: "Reintersect", lastName: "", fullName: "Reintersect" };

describe("typingLabels", () => {
  it("shows first names for multiple members and preserves their full accessible label", () => {
    expect(typingLabels([bruno, fabia])).toEqual({
      accessibleLabel: "Bruno Silva and Fabia Chen are typing…",
      visibleLabels: ["Bruno and Fabia are typing…", "2 typing…", "2 typing"],
    });
  });

  it("offers a single member's full name before shortening it", () => {
    expect(typingLabels([bruno])).toEqual({
      accessibleLabel: "Bruno Silva is typing…",
      visibleLabels: ["Bruno Silva is typing…", "Bruno is typing…", "1 typing…", "1 typing"],
    });
  });

  it("keeps duplicate normalized first names fully identified", () => {
    expect(
      typingLabels([
        bruno,
        { firstName: " BRUNO ", lastName: "Chen", fullName: "Bruno Chen" },
        fabia,
      ]).visibleLabels[0],
    ).toBe("Bruno Silva, Bruno Chen and Fabia are typing…");
  });

  it("preserves compound first names and names containing commas", () => {
    expect(
      typingLabels([
        { firstName: "Mary Jane", lastName: "Watson, Jr.", fullName: "Mary Jane Watson, Jr." },
      ]),
    ).toEqual({
      accessibleLabel: "Mary Jane Watson, Jr. is typing…",
      visibleLabels: [
        "Mary Jane Watson, Jr. is typing…",
        "Mary Jane is typing…",
        "1 typing…",
        "1 typing",
      ],
    });
  });

  it("retains partial names and canonical names without structured fields", () => {
    expect(
      typingLabels([{ firstName: "  Cher ", lastName: "", fullName: "" }]).visibleLabels[0],
    ).toBe("Cher is typing…");
    expect(
      typingLabels([{ firstName: "", lastName: " Chen ", fullName: "" }]).visibleLabels[1],
    ).toBe("Chen is typing…");
    expect(
      typingLabels([{ firstName: "", lastName: "", fullName: "Prince" }]).visibleLabels[1],
    ).toBe("Prince is typing…");
    expect(typingLabels([{ firstName: "", lastName: "", fullName: "" }]).visibleLabels[0]).toBe(
      "Someone is typing…",
    );
  });

  it("includes members beyond the three-avatar limit", () => {
    const members = [
      bruno,
      fabia,
      { firstName: "Ari", lastName: "Lee", fullName: "Ari Lee" },
      { firstName: "Jo", lastName: "Wu", fullName: "Jo Wu" },
    ];

    expect(typingLabels(members)).toEqual({
      accessibleLabel: "Bruno Silva, Fabia Chen, Ari Lee and Jo Wu are typing…",
      visibleLabels: ["Bruno, Fabia, Ari and Jo are typing…", "4 typing…", "4 typing"],
    });
  });

  it("names the agent alone without a stray last name", () => {
    expect(typingLabels([agent])).toEqual({
      accessibleLabel: "Reintersect is typing…",
      visibleLabels: ["Reintersect is typing…", "Reintersect is typing…", "1 typing…", "1 typing"],
    });
  });

  it("lists the agent after one member", () => {
    expect(typingLabels([maya, agent])).toEqual({
      accessibleLabel: "Maya Okafor and Reintersect are typing…",
      visibleLabels: ["Maya and Reintersect are typing…", "2 typing…", "2 typing"],
    });
  });

  it("lists the agent after two members", () => {
    expect(typingLabels([maya, theo, agent])).toEqual({
      accessibleLabel: "Maya Okafor, Theo Grant and Reintersect are typing…",
      visibleLabels: ["Maya, Theo and Reintersect are typing…", "3 typing…", "3 typing"],
    });
  });
});

describe("fitTypingLabel", () => {
  const measureFit = (availableWidth: number) =>
    fitTypingLabel({
      availableWidth,
      avatarWidth: 24,
      avatarStep: 18,
      gap: 8,
      memberCount: 5,
      labelWidths: [180, 54, 42],
    });

  it("accounts for the overlapping avatars and label gap at exact fit boundaries", () => {
    expect(measureFit(248)).toEqual({ avatarCount: 3, labelIndex: 0 });
    expect(measureFit(247)).toEqual({ avatarCount: 3, labelIndex: 1 });
  });

  it("reduces avatars only after the count label no longer fits", () => {
    expect(measureFit(110)).toEqual({ avatarCount: 3, labelIndex: 2 });
    expect(measureFit(109)).toEqual({ avatarCount: 2, labelIndex: 1 });
    expect(measureFit(91)).toEqual({ avatarCount: 1, labelIndex: 1 });
    expect(measureFit(73)).toEqual({ avatarCount: 1, labelIndex: 2 });
  });

  it("keeps the count ellipsis exactly when it fits without sacrificing avatars", () => {
    expect(measureFit(122)).toEqual({ avatarCount: 3, labelIndex: 1 });
    expect(measureFit(121)).toEqual({ avatarCount: 3, labelIndex: 2 });
    expect(measureFit(104)).toEqual({ avatarCount: 2, labelIndex: 1 });
    expect(measureFit(103)).toEqual({ avatarCount: 2, labelIndex: 2 });
  });

  it("restores names and avatars as the slot grows", () => {
    expect([91, 247, 248].map(measureFit)).toEqual([
      { avatarCount: 1, labelIndex: 1 },
      { avatarCount: 3, labelIndex: 1 },
      { avatarCount: 3, labelIndex: 0 },
    ]);
  });

  it("uses measured glyph widths even when a later candidate is wider", () => {
    expect(
      fitTypingLabel({
        availableWidth: 90,
        avatarWidth: 24,
        avatarStep: 18,
        gap: 8,
        memberCount: 1,
        labelWidths: [55, 70, 54, 42],
      }),
    ).toEqual({ avatarCount: 1, labelIndex: 0 });
  });
});
