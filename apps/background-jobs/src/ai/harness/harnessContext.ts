import { createHash } from "node:crypto";
import { SYSTEM_METADATA_CLOSE_TAG, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { Array, Option, pipe } from "effect";
import { CODING_GITHUB_ACCESS_PROMPT, HARNESS_GITHUB_ACCESS_PROMPT } from "#ai/codingPrompt";

export interface HarnessContextBlockOptions {
  readonly promptSuffix: string;
  readonly memoryBlock: Option.Option<string>;
}

export interface HarnessContextBlock {
  readonly text: string;
  readonly digest: string;
}

const metadataBody = (block: string) =>
  block.replace(`${SYSTEM_METADATA_OPEN_TAG}\n`, "").replace(`\n${SYSTEM_METADATA_CLOSE_TAG}`, "");

export const buildHarnessContextBlock = ({
  promptSuffix,
  memoryBlock,
}: HarnessContextBlockOptions) => {
  const sections = pipe(
    [
      promptSuffix.replace(CODING_GITHUB_ACCESS_PROMPT, HARNESS_GITHUB_ACCESS_PROMPT),
      ...Option.toArray(Option.map(memoryBlock, metadataBody)),
    ],
    Array.map((section) => section.trim()),
    Array.filter((section) => section.length > 0),
  );

  if (sections.length === 0) return Option.none<HarnessContextBlock>();

  const text = `${SYSTEM_METADATA_OPEN_TAG}\n${Array.join(sections, "\n\n")}\n${SYSTEM_METADATA_CLOSE_TAG}`;

  return Option.some<HarnessContextBlock>({
    text,
    digest: createHash("sha256").update(text).digest("hex"),
  });
};
