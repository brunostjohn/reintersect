import { createHash } from "node:crypto";
import { SYSTEM_METADATA_CLOSE_TAG, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { CODING_GITHUB_ACCESS_PROMPT } from "#ai/codingPrompt";
import { buildHarnessContextBlock } from "./harnessContext";

const SUFFIX =
  "\n\n## Trusted execution environment\nAvailable environment variable names: API_URL.\n\n## What you remember\nAda owns billing.";

const MEMORY_BLOCK = `${SYSTEM_METADATA_OPEN_TAG}\nmemory:\n- The launch moved to May (fact, workspace, 2 September 2026, id m1)\n${SYSTEM_METADATA_CLOSE_TAG}`;

const occurrences = (text: string, fragment: string) => text.split(fragment).length - 1;

describe("buildHarnessContextBlock", () => {
  it("renders the suffix and memory as one system metadata block", () => {
    const block = Option.getOrThrow(
      buildHarnessContextBlock({ promptSuffix: SUFFIX, memoryBlock: Option.some(MEMORY_BLOCK) }),
    );

    expect(block.text.startsWith(`${SYSTEM_METADATA_OPEN_TAG}\n## Trusted execution`)).toBe(true);
    expect(
      block.text.endsWith(
        `- The launch moved to May (fact, workspace, 2 September 2026, id m1)\n${SYSTEM_METADATA_CLOSE_TAG}`,
      ),
    ).toBe(true);
    expect(occurrences(block.text, SYSTEM_METADATA_OPEN_TAG)).toBe(1);
    expect(occurrences(block.text, SYSTEM_METADATA_CLOSE_TAG)).toBe(1);
    expect(block.text).toContain("Ada owns billing.\n\nmemory:\n");
  });

  it("digests the rendered text with SHA-256 and keeps it stable for the same context", () => {
    const options = { promptSuffix: SUFFIX, memoryBlock: Option.some(MEMORY_BLOCK) };
    const first = Option.getOrThrow(buildHarnessContextBlock(options));
    const second = Option.getOrThrow(buildHarnessContextBlock({ ...options }));

    expect(first.digest).toBe(createHash("sha256").update(first.text).digest("hex"));
    expect(second).toStrictEqual(first);
  });

  it("changes the digest when the context changes", () => {
    const withMemory = Option.getOrThrow(
      buildHarnessContextBlock({ promptSuffix: SUFFIX, memoryBlock: Option.some(MEMORY_BLOCK) }),
    );
    const withoutMemory = Option.getOrThrow(
      buildHarnessContextBlock({ promptSuffix: SUFFIX, memoryBlock: Option.none() }),
    );

    expect(withoutMemory.digest).not.toBe(withMemory.digest);
  });

  it("drops the sandbox GitHub credential paragraph the agent's own shell cannot use", () => {
    const block = Option.getOrThrow(
      buildHarnessContextBlock({
        promptSuffix: `${SUFFIX}\n\n${CODING_GITHUB_ACCESS_PROMPT}`,
        memoryBlock: Option.none(),
      }),
    );

    expect(block.text).not.toContain(CODING_GITHUB_ACCESS_PROMPT);
    expect(block).toStrictEqual(
      Option.getOrThrow(
        buildHarnessContextBlock({ promptSuffix: SUFFIX, memoryBlock: Option.none() }),
      ),
    );
  });

  it("renders nothing when there is no context to send", () => {
    expect(
      buildHarnessContextBlock({ promptSuffix: "\n\n", memoryBlock: Option.none() }),
    ).toStrictEqual(Option.none());
  });
});
