import type { CardReadBack } from "#circleChat/cards/readBack";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { cardUpdateLanded } from "#circleChat/cards/readBack";

const QUESTION = { messageId: "message-1", askedBy: "member-1", addressedTo: ["member-2"] };

const card = (overrides: Partial<CardReadBack> = {}) =>
  Option.some<CardReadBack>({
    revision: 4,
    titleSource: "machine",
    titleText: "Launch email owner",
    whereStands: "Fabia owns it",
    lineShown: true,
    openQuestions: [QUESTION],
    engaged: false,
    ...overrides,
  });

describe("cardUpdateLanded", () => {
  it("lands an update whose revision the card carries", () => {
    expect(
      cardUpdateLanded(card({ whereStands: "Fabia drafted it" }), {
        postId: "post-1",
        revision: 4,
        whereStands: "Fabia owns it",
      }),
    ).toBe(true);
  });

  it("lands an update the card already matches, compared by value", () => {
    expect(
      cardUpdateLanded(card(), {
        postId: "post-1",
        revision: 5,
        titleText: "Launch email owner",
        whereStands: "Fabia owns it",
        openQuestions: [{ ...QUESTION, addressedTo: ["member-2"] }],
      }),
    ).toBe(true);
  });

  it("ignores a machine title on a card a person titled", () => {
    expect(
      cardUpdateLanded(card({ titleSource: "person", titleText: "Who sends the email" }), {
        postId: "post-1",
        revision: 5,
        titleText: "Launch email owner",
      }),
    ).toBe(true);
  });

  it("reports a differing line or question list as not landed", () => {
    expect(
      cardUpdateLanded(card(), { postId: "post-1", revision: 5, whereStands: "Fabia drafted it" }),
    ).toBe(false);
    expect(cardUpdateLanded(card(), { postId: "post-1", revision: 5, openQuestions: [] })).toBe(
      false,
    );
  });

  it("reports a line whose shown flag differs as not landed", () => {
    expect(
      cardUpdateLanded(card(), {
        postId: "post-1",
        revision: 5,
        whereStands: "Fabia owns it",
        lineShown: false,
      }),
    ).toBe(false);
    expect(
      cardUpdateLanded(card(), {
        postId: "post-1",
        revision: 5,
        whereStands: "Fabia owns it",
        lineShown: true,
      }),
    ).toBe(true);
  });

  it("never treats an agreement as already landed", () => {
    expect(
      cardUpdateLanded(card(), {
        postId: "post-1",
        revision: 5,
        whereStands: "Fabia owns it",
        agreedStatement: "Fabia sends the launch email.",
      }),
    ).toBe(false);
  });

  it("lands engaged once the card is engaged, whoever set it", () => {
    expect(
      cardUpdateLanded(card({ engaged: true }), { postId: "post-1", revision: 5, engaged: true }),
    ).toBe(true);
    expect(cardUpdateLanded(card(), { postId: "post-1", revision: 5, engaged: true })).toBe(false);
  });

  it("reports a missing card as not landed", () => {
    expect(cardUpdateLanded(Option.none(), { postId: "post-1", revision: 5 })).toBe(false);
  });
});
