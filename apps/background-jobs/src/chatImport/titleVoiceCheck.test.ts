import type { TitleVoiceInput } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PROMOTED_TITLE_MAX_LENGTH } from "#chatImport/constants";
import {
  isTitleCase,
  normalizeVoiceTitle,
  titleViolations,
  writesLowercase,
} from "#chatImport/titleVoiceCheck";

const LOWERCASE_AUTHOR: TitleVoiceInput = {
  authorName: "kai",
  channelName: "#eng",
  firstMessage: "deploy is stuck on the migration step, can someone look",
  replies: [{ from: "lin", byAuthor: false, text: "Looking now, it leverages the old lock." }],
  voiceSample: ["ship it", "db is slow again lol", "anyone seen the Postgres dashboard"],
};

const SENTENCE_AUTHOR: TitleVoiceInput = {
  authorName: "Lin",
  channelName: "#eng",
  firstMessage: "We shipped the ability to enable replication slot failover.",
  replies: [],
  voiceSample: ["Thanks, that works for me.", "I will look at it tomorrow."],
};

describe("normalizeVoiceTitle", () => {
  it("trims, collapses whitespace and keeps the first line", () => {
    expect(normalizeVoiceTitle("  deploy   is\tstuck \n second line")).toBe("deploy is stuck");
  });

  it("strips wrapping quotes, nested or curly", () => {
    expect(normalizeVoiceTitle('"deploy is stuck"')).toBe("deploy is stuck");
    expect(normalizeVoiceTitle("“'deploy is stuck'”")).toBe("deploy is stuck");
    expect(normalizeVoiceTitle("kai's deploy")).toBe("kai's deploy");
  });

  it("strips a label prefix", () => {
    expect(normalizeVoiceTitle("Title: deploy is stuck")).toBe("deploy is stuck");
    expect(normalizeVoiceTitle("subject:deploy is stuck")).toBe("deploy is stuck");
  });

  it("cuts at a word boundary within the max length without an ellipsis", () => {
    const title = normalizeVoiceTitle(`${"word ".repeat(30)}end`);

    expect(title.length).toBeLessThanOrEqual(PROMOTED_TITLE_MAX_LENGTH);
    expect(title.endsWith("word")).toBe(true);
    expect(title).not.toContain("…");
  });

  it("drops joiners left behind by the cut", () => {
    const title = normalizeVoiceTitle(`${"a".repeat(77)}, bb cc`);

    expect(title).toBe("a".repeat(77));
  });

  it("returns an empty string for blank output", () => {
    expect(normalizeVoiceTitle("  \n ")).toBe("");
  });
});

describe("style detection", () => {
  it("detects title case but not a sentence with a proper noun or acronyms", () => {
    expect(isTitleCase("Replication Slot Failover Is Live")).toBe(true);
    expect(isTitleCase("Deploy Postgres on AWS")).toBe(false);
    expect(isTitleCase("Replication slot failover is live")).toBe(false);
  });

  it("detects a lowercase writer", () => {
    expect(writesLowercase(["ship it", "db is slow", "Postgres again"])).toBe(true);
    expect(writesLowercase(["Ship it", "The db is slow"])).toBe(false);
    expect(writesLowercase([""])).toBe(false);
  });
});

describe("titleViolations", () => {
  it("accepts a title in the author's voice", () => {
    expect(titleViolations("deploy stuck on the migration step", LOWERCASE_AUTHOR)).toEqual([]);
    expect(titleViolations("Replication slot failover is shipped", SENTENCE_AUTHOR)).toEqual([]);
  });

  it("rejects an empty title", () => {
    expect(titleViolations("", LOWERCASE_AUTHOR)).toContain("empty");
  });

  it("rejects dashes the author does not use", () => {
    expect(titleViolations("deploy stuck — migration step", LOWERCASE_AUTHOR)).toEqual(["dash"]);
    expect(titleViolations("deploy stuck – migration step", LOWERCASE_AUTHOR)).toEqual(["dash"]);
    expect(titleViolations("deploy stuck - migration step", LOWERCASE_AUTHOR)).toEqual(["dash"]);
    expect(titleViolations("deploy stuck -- migration step", LOWERCASE_AUTHOR)).toEqual(["dash"]);
    expect(titleViolations("deploy-time migration stuck", LOWERCASE_AUTHOR)).toEqual([]);
  });

  it("allows a dash form the author writes", () => {
    const dashing = { ...LOWERCASE_AUTHOR, firstMessage: "hey all - deploy is stuck" };

    expect(titleViolations("deploy stuck - migration step", dashing)).toEqual([]);
    expect(titleViolations("deploy stuck — migration step", dashing)).toEqual(["dash"]);
  });

  it("rejects stock AI words unless the thread uses them", () => {
    expect(titleViolations("delving into the stuck deploy", LOWERCASE_AUTHOR)).toEqual(["aiWord"]);
    expect(titleViolations("a robust fix for the deploy", LOWERCASE_AUTHOR)).toEqual(["aiWord"]);
    expect(titleViolations("deploy leverages the old lock", LOWERCASE_AUTHOR)).toEqual([]);
  });

  it("rejects title case when the author does not write it", () => {
    expect(titleViolations("Replication Slot Failover Is Shipped", SENTENCE_AUTHOR)).toEqual([
      "titleCase",
    ]);

    const titled = { ...SENTENCE_AUTHOR, voiceSample: ["Weekly Release Notes For Mobile"] };

    expect(titleViolations("Replication Slot Failover Is Shipped", titled)).toEqual([]);
  });

  it("rejects a capitalised title for a lowercase author unless the author capitalises that word", () => {
    expect(titleViolations("Deploy stuck on migration", LOWERCASE_AUTHOR)).toEqual(["casing"]);
    expect(titleViolations("Postgres dashboard is slow", LOWERCASE_AUTHOR)).toEqual([]);
    expect(titleViolations("CI is stuck again", LOWERCASE_AUTHOR)).toEqual([]);
  });

  it("rejects a trailing period but not an ellipsis", () => {
    expect(titleViolations("deploy is stuck.", LOWERCASE_AUTHOR)).toEqual(["trailingPeriod"]);
    expect(titleViolations("deploy is stuck...", LOWERCASE_AUTHOR)).toEqual([]);
    expect(titleViolations("deploy is stuck?", LOWERCASE_AUTHOR)).toEqual([]);
  });

  it("rejects wrapping quotes", () => {
    expect(titleViolations('"deploy is stuck"', LOWERCASE_AUTHOR)).toEqual(["quotes"]);
  });

  it("rejects emoji when the author never uses them", () => {
    expect(titleViolations("deploy is stuck \u{1f525}", LOWERCASE_AUTHOR)).toEqual(["emoji"]);
    expect(titleViolations("deploy is stuck :fire:", LOWERCASE_AUTHOR)).toEqual(["emoji"]);

    const emojiAuthor = { ...LOWERCASE_AUTHOR, voiceSample: ["ship it :rocket:"] };

    expect(titleViolations("deploy is stuck \u{1f525}", emojiAuthor)).toEqual([]);
  });

  it("rejects a staged colon unless the author writes colons", () => {
    expect(titleViolations("the deploy: a saga", LOWERCASE_AUTHOR)).toEqual(["colon"]);
    expect(titleViolations("deploy at 10:30 is stuck", LOWERCASE_AUTHOR)).toEqual([]);

    const colonAuthor = { ...LOWERCASE_AUTHOR, voiceSample: ["fyi: deploys are paused"] };

    expect(titleViolations("the deploy: a saga", colonAuthor)).toEqual([]);
  });

  it("rejects not X but Y contrasts", () => {
    expect(titleViolations("not a deploy bug but a lock", LOWERCASE_AUTHOR)).toEqual(["contrast"]);
    expect(titleViolations("not just slow, but stuck", LOWERCASE_AUTHOR)).toEqual(["contrast"]);
    expect(titleViolations("a lock issue, not a deploy bug", LOWERCASE_AUTHOR)).toEqual([
      "contrast",
    ]);
  });

  it("rejects a title that repeats the first message", () => {
    const short = { ...LOWERCASE_AUTHOR, firstMessage: "testing the connect bridge" };
    const sentences = {
      ...SENTENCE_AUTHOR,
      firstMessage: "Shipping on Thursday. Anyone around to help with the release notes?",
    };

    expect(titleViolations("testing the connect bridge", short)).toEqual(["echo"]);
    expect(titleViolations("testing connect bridge", short)).toEqual(["echo"]);
    expect(titleViolations("connect bridge smoke test", short)).toEqual([]);
    expect(titleViolations("Shipping on Thursday", sentences)).toEqual(["echo"]);
    expect(titleViolations("Thursday release needs a hand", sentences)).toEqual([]);
  });

  it("keeps an import title that reuses only part of the first message", () => {
    expect(titleViolations("deploy stuck on the migration step", LOWERCASE_AUTHOR)).toEqual([]);
    expect(
      titleViolations("deploy is stuck on the migration step, can someone look", LOWERCASE_AUTHOR),
    ).toEqual(["echo"]);
    expect(titleViolations("Replication slot failover is shipped", SENTENCE_AUTHOR)).toEqual([]);
    expect(
      titleViolations(
        "We shipped the ability to enable replication slot failover",
        SENTENCE_AUTHOR,
      ),
    ).toEqual(["echo"]);
  });

  it("reports every broken rule", () => {
    expect(titleViolations("Delving Into The Deploy Saga — Explained.", SENTENCE_AUTHOR)).toEqual([
      "dash",
      "aiWord",
      "titleCase",
      "trailingPeriod",
    ]);
  });
});
