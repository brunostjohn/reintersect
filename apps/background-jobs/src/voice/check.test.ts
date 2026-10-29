import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { countEmoji, proseFeedback, proseViolations } from "#voice/check";

const violations = (text: string) => proseViolations(text, { emojiCap: 0 });

describe("proseViolations", () => {
  it("accepts plain chat prose", () => {
    expect(
      violations(
        "The deploy is stuck on the migration step. I restarted the worker and it's moving again.",
      ),
    ).toEqual([]);
  });

  it("flags Rei as a whole word only when the caller asks for the product name", () => {
    const named = (text: string) => proseViolations(text, { emojiCap: 0, productName: true });

    expect(named("Rei agent delegation")).toEqual(["productNickname"]);
    expect(named("Ask REI to triage it.")).toEqual(["productNickname"]);
    expect(named("Reintersect agent delegation and a reissued invoice")).toEqual([]);
    expect(violations("Rei agent delegation")).toEqual([]);
  });

  it("flags dashes used as punctuation", () => {
    expect(violations("The deploy \u2014 which failed \u2014 is back.")).toEqual(["dash"]);
    expect(violations("It runs from 10\u201320 minutes.")).toEqual(["dash"]);
    expect(violations("The deploy failed - again.")).toEqual(["dash"]);
    expect(violations("The deploy failed -- again.")).toEqual(["dash"]);
    expect(violations("The deploy--again--failed.")).toEqual(["dash"]);
  });

  it("ignores list markers, hyphenated words, rules, tables, code and URLs when looking for dashes", () => {
    expect(violations("- first item\n  * nested item\n1. numbered item")).toEqual([]);
    expect(violations("A deploy-time check and a well-known fix.")).toEqual([]);
    expect(violations("Above\n\n---\n\n| a | b |\n| --- | :-: |\n| c | d |")).toEqual([]);
    expect(violations("Run `git log --oneline - x` first.")).toEqual([]);
    expect(violations("```\na - b \u2014 c\n```\nDone.")).toEqual([]);
    expect(
      violations("See [the plan](https://example.com/a--b) or https://example.com/c--d today."),
    ).toEqual([]);
  });

  it("flags stock AI words with a word boundary, in any case", () => {
    expect(violations("We should delve into the logs.")).toEqual(["aiWord"]);
    expect(violations("Delving into it now.")).toEqual(["aiWord"]);
    expect(violations("It LEVERAGES the cache.")).toEqual(["aiWord"]);
    expect(violations("That is factually right.")).toEqual([]);
    expect(violations("The fix lives in `robust.ts`.")).toEqual([]);
    expect(violations("Open [the file](https://example.com/crucial) now.")).toEqual([]);
  });

  it("flags not X but Y contrasts", () => {
    expect(violations("It's not a bug but a lock.")).toEqual(["contrast"]);
    expect(violations("It's not just slow, but stuck.")).toEqual(["contrast"]);
    expect(violations("Not only faster but also cheaper.")).toEqual(["contrast"]);
    expect(violations("We ship on Friday, not Monday.")).toEqual(["contrast"]);
    expect(violations("It isn't just a bug, it's a design flaw.")).toEqual(["contrast"]);
    expect(violations("It's not the deploy, it's the migration.")).toEqual(["contrast"]);
    expect(violations("It’s not the deploy, it’s the migration.")).toEqual(["contrast"]);
  });

  it("does not flag hedges, concessions or plain negation as contrasts", () => {
    expect(violations("I'm not sure, but I think the deploy failed.")).toEqual([]);
    expect(violations("It works, not sure why.")).toEqual([]);
    expect(violations("It's not ready yet but should be tomorrow.")).toEqual([]);
    expect(violations("I did not check the logs but the deploy looks fine.")).toEqual([]);
    expect(violations("It's broken, it's been down since noon.")).toEqual([]);
    expect(violations("Use `not a but b` in the query.")).toEqual([]);
  });

  it("flags a staged opener before a colon", () => {
    expect(violations("Here's the thing: the lock never releases.")).toEqual(["stagedColon"]);
    expect(violations("Short answer: yes.")).toEqual(["stagedColon"]);
    expect(violations("The fix: restart the worker.")).toEqual(["stagedColon"]);
    expect(violations("- Bottom line: it works.")).toEqual(["stagedColon"]);
  });

  it("allows a colon that introduces a list or sits inside a sentence", () => {
    expect(violations("Two options:\n- restart\n- roll back")).toEqual([]);
    expect(violations("Here's what I found:\n1. The lock is held.")).toEqual([]);
    expect(violations("The deploy starts at 10:30 today.")).toEqual([]);
    expect(violations("I checked three places: logs, metrics and traces.")).toEqual([]);
  });

  it("flags stock openers and sign-offs", () => {
    expect(violations("Great question! The lock is held.")).toEqual(["stockPhrase"]);
    expect(violations("Certainly! I restarted it.")).toEqual(["stockPhrase"]);
    expect(violations("I restarted it. I hope this helps.")).toEqual(["stockPhrase"]);
    expect(violations("Let me know if you need anything else.")).toEqual(["stockPhrase"]);
    expect(violations("Happy to help with that.")).toEqual(["stockPhrase"]);
    expect(violations("Feel free to ping me.")).toEqual(["stockPhrase"]);
  });

  it("does not flag ordinary uses of the same words", () => {
    expect(violations("It's certainly slower than before.")).toEqual([]);
    expect(violations("I let them know if they asked.")).toEqual([]);
    expect(violations("Paste `let me know if you` into the test.")).toEqual([]);
  });

  it("flags bold labels", () => {
    expect(violations("**Summary:** the deploy is stuck.")).toEqual(["boldLabel"]);
    expect(violations("- **Cause**: a held lock.")).toEqual(["boldLabel"]);
    expect(violations("__Note:__ the worker restarted.")).toEqual(["boldLabel"]);
  });

  it("allows bold words that are not labels", () => {
    expect(violations("The **deploy** is stuck.")).toEqual([]);
    expect(violations("**Note that the worker restarted.**")).toEqual([]);
    expect(violations("Write `**Summary:**` in the template.")).toEqual([]);
  });

  it("flags more emoji than the cap allows", () => {
    expect(proseViolations("Shipped :tada:", { emojiCap: 0 })).toEqual(["emojiCap"]);
    expect(proseViolations("Shipped :tada:", { emojiCap: 1 })).toEqual([]);
    expect(proseViolations("Shipped 🎉🎉", { emojiCap: 1 })).toEqual(["emojiCap"]);
    expect(proseViolations("Shipped 🎉 :party_parrot:", { emojiCap: 2 })).toEqual([]);
  });

  it("does not count times, code or text symbols as emoji", () => {
    expect(violations("Meet at 10:30:45 today.")).toEqual([]);
    expect(violations("Use `:tada:` in the test.")).toEqual([]);
    expect(violations("Reintersect™ and ©.")).toEqual([]);
  });

  it("reports every broken rule once, in a stable order", () => {
    expect(
      proseViolations(
        "Great question \u2014 it's not a bug but a lock.\n**Cause:** a robust lock 🎉 🎉",
        { emojiCap: 1 },
      ),
    ).toEqual(["dash", "aiWord", "contrast", "stockPhrase", "boldLabel", "emojiCap"]);
  });
});

describe("countEmoji", () => {
  it("counts unicode emoji by grapheme and shortcodes by token", () => {
    expect(countEmoji("🇮🇪 👨‍👩‍👧 ❤️ 👍🏽")).toBe(4);
    expect(countEmoji(":tada: :+1: :party_parrot:")).toBe(3);
    expect(countEmoji("a:b:c at 10:30:45 ™ ©")).toBe(0);
  });
});

describe("proseFeedback", () => {
  it("writes one plain sentence per distinct violation", () => {
    const feedback = proseFeedback(["dash", "contrast", "dash"]);
    const lines = feedback.split("\n");

    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("dash");
    expect(lines[1]).toContain("not X but Y");
  });

  it("returns nothing when there is nothing to fix", () => {
    expect(proseFeedback([])).toBe("");
  });

  it("never uses a dash itself", () => {
    const feedback = proseFeedback([
      "dash",
      "aiWord",
      "contrast",
      "stagedColon",
      "stockPhrase",
      "boldLabel",
      "emojiCap",
    ]);

    expect(feedback.split("\n")).toHaveLength(7);
    expect(Array.some(feedback.split("\n"), (line) => /[\u2013\u2014]|\s-{1,2}\s/.test(line))).toBe(
      false,
    );
  });
});
