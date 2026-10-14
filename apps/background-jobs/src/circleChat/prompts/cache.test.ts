import { describe, expect, it } from "@effect/vitest";
import {
  appendToPrompt,
  generationPrompt,
  instructedPromptParts,
  joinPromptParts,
  promptText,
  structuringCacheKey,
} from "#circleChat/prompts/cache";
import { cardRepairPrompt, cardRepairSuffix } from "#circleChat/prompts/cards";

describe("structuring prompt caching", () => {
  const parts = instructedPromptParts({
    instructions: ["Do the task.", "Answer in JSON."],
    body: ["Messages:", "[m1] Ada: hi"],
  });

  it("splits after the instructions without changing a byte of the prompt", () => {
    expect(parts.prefix).toBe("Do the task.\nAnswer in JSON.");
    expect(joinPromptParts(parts)).toBe(
      ["Do the task.", "Answer in JSON.", "", "Messages:", "[m1] Ada: hi"].join("\n"),
    );
  });

  it("keeps the cached prefix on a repair and repairs a plain prompt the same way", () => {
    const cached = { ...parts, cacheKey: structuringCacheKey({ task: "line", scopeId: "post-1" }) };
    const repair = cardRepairSuffix({ previous: { line: "" }, problems: ["It is empty"] });
    const repaired = appendToPrompt(cached, repair);

    expect(repaired).toMatchObject({ prefix: parts.prefix, cacheKey: "circle-chat:line:post-1" });
    expect(promptText(repaired)).toBe(
      cardRepairPrompt({
        prompt: joinPromptParts(parts),
        previous: { line: "" },
        problems: ["It is empty"],
      }),
    );
  });

  it("sends an explicit 30 minute cache only for a keyed prompt", () => {
    expect(generationPrompt("plain")).toBe("plain");
    expect(
      generationPrompt({
        ...parts,
        cacheKey: structuringCacheKey({ task: "assign", variant: "low", scopeId: "team-1" }),
      }),
    ).toEqual({
      prefix: parts.prefix,
      suffix: parts.suffix,
      cache: { key: "circle-chat:assign-low:team-1", ttl: "30m" },
    });
  });
});
