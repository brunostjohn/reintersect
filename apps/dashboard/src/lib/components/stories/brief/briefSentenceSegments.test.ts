import { describe, expect, it } from "vitest";
import { briefSentenceSegments } from "./briefSentenceSegments";

const mention = (id: string, title: string) => ({ id, emoji: null, title, machine: false });

const APP = mention("story_app", "Mobile app");

const PRICING = mention("story_pricing", "Pricing v2");

const ONBOARDING = mention("story_onboarding", "Onboarding");

const CUSTOMER_ONBOARDING = mention("story_customer_onboarding", "Customer onboarding");

const text = (value: string) => ({ kind: "text", text: value });

const story = (value: ReturnType<typeof mention>) => ({ kind: "story", mention: value });

describe("briefSentenceSegments", () => {
  it("turns a cited story's title into a chip where the sentence names it, ignoring case", () => {
    expect(briefSentenceSegments("The mobile app build is waiting on Grace.", [APP])).toEqual([
      text("The "),
      story(APP),
      text(" build is waiting on Grace."),
    ]);
  });

  it("chips only the first time a title appears", () => {
    expect(
      briefSentenceSegments("Pricing v2 slipped, so Pricing v2 moves to May.", [PRICING]),
    ).toEqual([story(PRICING), text(" slipped, so Pricing v2 moves to May.")]);
  });

  it("never chips a title inside a longer word", () => {
    expect(
      briefSentenceSegments("Preonboarding checks run before onboarding starts.", [ONBOARDING]),
    ).toEqual([text("Preonboarding checks run before "), story(ONBOARDING), text(" starts.")]);
    expect(briefSentenceSegments("Onboardings stalled this week.", [ONBOARDING])).toEqual([
      text("Onboardings stalled this week."),
    ]);
  });

  it("ends a title at punctuation and possessives", () => {
    expect(briefSentenceSegments("The Mobile app's build is late.", [APP])).toEqual([
      text("The "),
      story(APP),
      text("'s build is late."),
    ]);
    expect(briefSentenceSegments("Checkout (Pricing v2) ships Monday.", [PRICING])).toEqual([
      text("Checkout ("),
      story(PRICING),
      text(") ships Monday."),
    ]);
  });

  it("lets the longer title win where two titles overlap", () => {
    expect(
      briefSentenceSegments("Customer onboarding waits while onboarding copy ships.", [
        ONBOARDING,
        CUSTOMER_ONBOARDING,
      ]),
    ).toEqual([
      story(CUSTOMER_ONBOARDING),
      text(" waits while "),
      story(ONBOARDING),
      text(" copy ships."),
    ]);
  });

  it("keeps the sentence's order whatever order the stories were cited in", () => {
    expect(briefSentenceSegments("The mobile app waits on Pricing v2.", [PRICING, APP])).toEqual([
      text("The "),
      story(APP),
      text(" waits on "),
      story(PRICING),
      text("."),
    ]);
  });

  it("leaves a cited story out of the sentence when its title isn't there", () => {
    expect(briefSentenceSegments("Annual plans are settling into the launch.", [PRICING])).toEqual([
      text("Annual plans are settling into the launch."),
    ]);
  });

  it("never chips an untitled story or a sentence without stories", () => {
    expect(briefSentenceSegments("Two stories went quiet.", [mention("story_blank", "")])).toEqual([
      text("Two stories went quiet."),
    ]);
    expect(briefSentenceSegments("Two stories went quiet.", [])).toEqual([
      text("Two stories went quiet."),
    ]);
  });

  it("matches titles with pattern characters literally", () => {
    const beta = mention("story_beta", "C++ (beta)");
    const release = mention("story_release", "v2.0");

    expect(briefSentenceSegments("Ship C++ (beta) today.", [beta])).toEqual([
      text("Ship "),
      story(beta),
      text(" today."),
    ]);
    expect(briefSentenceSegments("The v2x0 tag is wrong.", [release])).toEqual([
      text("The v2x0 tag is wrong."),
    ]);
  });

  it("treats accented letters as part of a word", () => {
    const cafe = mention("story_cafe", "Café");

    expect(briefSentenceSegments("Le café ouvre.", [cafe])).toEqual([
      text("Le "),
      story(cafe),
      text(" ouvre."),
    ]);
    expect(briefSentenceSegments("Les cafés ouvrent.", [cafe])).toEqual([
      text("Les cafés ouvrent."),
    ]);
  });
});
