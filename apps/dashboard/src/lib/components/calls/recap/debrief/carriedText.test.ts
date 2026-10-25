import { RECAP_PEOPLE } from "@reintersect/recap-svelte/fixtures";
import { describe, expect, it } from "vitest";
import { carriedOwner, carriedText } from "./carriedText";

describe("carriedText", () => {
  it("moves a leading owner name into the owner, the way the echo copy strips it", () => {
    expect(
      carriedText(
        "Bruno St John: Send a follow-up meeting invite after the team has reviewed the trial.",
      ),
    ).toEqual({
      text: "Send a follow-up meeting invite after the team has reviewed the trial.",
      owner: "Bruno St John",
      probable: false,
    });
    expect(carriedText("Alex Chen (Northwind): Send the SOC 2 report.")).toEqual({
      text: "Send the SOC 2 report.",
      owner: "Alex Chen",
      probable: false,
    });
  });

  it("strips a promiser who will do something when the rest reads as a step", () => {
    expect(carriedText("Alex Chen (Northwind) will send the SOC 2 report by Friday.")).toEqual({
      text: "Send the SOC 2 report by Friday.",
      owner: "Alex Chen",
      probable: false,
    });
    expect(carriedText("Northwind will share two customer references.")).toEqual({
      text: "Share two customer references.",
      owner: "Northwind",
      probable: false,
    });
  });

  it("keeps the sentence when the promiser isn't a plain name", () => {
    expect(carriedText("A guest will send the pricing sheet.")).toEqual({
      text: "A guest will send the pricing sheet.",
      owner: null,
      probable: false,
    });
    expect(carriedText("Northwind said the vendor will send it.")).toEqual({
      text: "Northwind said the vendor will send it.",
      owner: null,
      probable: false,
    });
    expect(carriedText("Priya will Onboard their team.")).toEqual({
      text: "Priya will Onboard their team.",
      owner: null,
      probable: false,
    });
  });

  it("marks an owner named from a guessed voice as probable", () => {
    expect(carriedText("Sam Okafor (probably): Write the billing migration runbook.")).toEqual({
      text: "Write the billing migration runbook.",
      owner: "Sam Okafor",
      probable: true,
    });
    expect(carriedText("Alex Chen (Northwind) (probably) will send the SOC 2 report.")).toEqual({
      text: "Send the SOC 2 report.",
      owner: "Alex Chen",
      probable: true,
    });
  });

  it("strips a colon label without naming an owner when it isn't a name, and leaves times alone", () => {
    expect(carriedText("follow up: send the deck")).toEqual({
      text: "send the deck",
      owner: null,
      probable: false,
    });
    expect(carriedText("Meet at 10:30 with legal.")).toEqual({
      text: "Meet at 10:30 with legal.",
      owner: null,
      probable: false,
    });
  });
});

describe("carriedOwner", () => {
  it("uses the person from this call when the name matches", () => {
    expect(
      carriedOwner({ owner: "ada lovelace", counterpart: "Northwind", people: RECAP_PEOPLE }),
    ).toEqual({ id: "member-ada", name: "Ada Lovelace", image: null, imageSrcset: undefined });
  });

  it("draws a generated face for someone who wasn't on this call", () => {
    expect(
      carriedOwner({ owner: "Alex Chen", counterpart: "Northwind", people: RECAP_PEOPLE }),
    ).toEqual({ id: "owner:Alex Chen", name: "Alex Chen", image: null, imageSrcset: undefined });
  });

  it("names no owner when there is none or it is only the company", () => {
    expect(
      carriedOwner({ owner: null, counterpart: "Northwind", people: RECAP_PEOPLE }),
    ).toBeNull();
    expect(
      carriedOwner({ owner: "Northwind", counterpart: "Northwind", people: RECAP_PEOPLE }),
    ).toBeNull();
  });
});
