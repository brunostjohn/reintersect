import type { NamingChannel } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { DEFAULT_CIRCLE_EMOJI } from "#proposal/deterministic";
import { fallbackCircle, inverseChannelFrequency } from "./fallbackNames.ts";

const PAYMENTS = [
  ["payments", "api"],
  ["payments", "web"],
  ["payments", "oncall"],
];

const GROWTH = [
  ["ads", "growth", "engineering"],
  ["seo", "growth", "engineering"],
  ["engineering", "growth", "email"],
];

const DESIGN = [["design", "lab"]];

const UNTOKENIZED = [[]];

const WORKSPACE = [...PAYMENTS, ...GROWTH, ...DESIGN, ...UNTOKENIZED, ["engineering", "oncall"]];

const inverseFrequency = inverseChannelFrequency(WORKSPACE);

const channel = (name: string, text: Partial<NamingChannel> = {}): NamingChannel => ({
  name,
  topic: "",
  purpose: "",
  memberCount: null,
  ...text,
});

const channelsOf = (tokenLists: ReadonlyArray<ReadonlyArray<string>>) =>
  Array.map(tokenLists, (tokens) => channel(tokens.join("-")));

describe("fallbackCircle", () => {
  it("names a community after the leading words its channels share", () => {
    expect(
      fallbackCircle({
        communityId: 1,
        tokenLists: PAYMENTS,
        channels: [
          channel("payments-api", { topic: "Deploy freeze" }),
          channel("payments-web", { purpose: "Card and bank payouts" }),
          channel("payments-oncall"),
        ],
        inverseFrequency,
      }),
    ).toEqual({
      communityId: 1,
      name: "Payments",
      emoji: DEFAULT_CIRCLE_EMOJI,
      description: "Card and bank payouts",
      kind: "team",
      coherent: false,
    });
    expect(
      fallbackCircle({
        communityId: 3,
        tokenLists: DESIGN,
        channels: [channel("design-lab", { topic: "Critiques" })],
        inverseFrequency,
      }),
    ).toMatchObject({ name: "Design Lab", description: "Critiques" });
  });

  it("falls back to the distinctive words several channels share, then the channel name", () => {
    expect(
      fallbackCircle({
        communityId: 2,
        tokenLists: GROWTH,
        channels: channelsOf(GROWTH),
        inverseFrequency,
      }),
    ).toMatchObject({ name: "Growth Engineering", description: "" });
    expect(
      fallbackCircle({
        communityId: 4,
        tokenLists: UNTOKENIZED,
        channels: [channel("2024")],
        inverseFrequency,
      }),
    ).toMatchObject({ name: "2024", emoji: DEFAULT_CIRCLE_EMOJI });
  });
});

describe("inverseChannelFrequency", () => {
  it("weighs a word by how few channels use it and gives an unseen word no weight", () => {
    expect(inverseFrequency("design")).toBeCloseTo(Math.log(9));
    expect(inverseFrequency("engineering")).toBeCloseTo(Math.log(9 / 4));
    expect(inverseFrequency("design")).toBeGreaterThan(inverseFrequency("payments"));
    expect(inverseFrequency("unseen")).toBe(0);
  });
});
