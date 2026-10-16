import type { HarnessPromptVariableContext } from "./harnessInstructions";
import { createHash } from "node:crypto";
import {
  profileName,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
} from "@reintersect/effect/utils";
import { Array, Option, pipe } from "effect";
import { CODING_GITHUB_ACCESS_PROMPT, HARNESS_GITHUB_ACCESS_PROMPT } from "#ai/codingPrompt";
import { promptContextValue } from "#ai/prompts/index";

export interface HarnessContextBlockOptions
  extends Pick<HarnessPromptVariableContext, "user" | "workspace"> {
  readonly memberId: string;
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
  memberId,
  user,
  workspace,
  promptSuffix,
  memoryBlock,
}: HarnessContextBlockOptions) => {
  const requester = promptContextValue(profileName(user)) || "Teammate";
  const currentTurn = [
    "## Current turn",
    `Requesting user: ${requester}`,
    `Requesting member ID: ${promptContextValue(memberId)}`,
    `Workspace: ${promptContextValue(workspace.name)}`,
    "These are the current requester details, superseding the initial user label in the session instructions. Each message's sender metadata identifies its author, who may be a different participant.",
  ].join("\n");
  const sections = pipe(
    [
      currentTurn,
      promptSuffix.replace(CODING_GITHUB_ACCESS_PROMPT, HARNESS_GITHUB_ACCESS_PROMPT),
      ...Option.toArray(Option.map(memoryBlock, metadataBody)),
    ],
    Array.map((section) => section.trim()),
    Array.filter((section) => section.length > 0),
  );

  const text = `${SYSTEM_METADATA_OPEN_TAG}\n${Array.join(sections, "\n\n")}\n${SYSTEM_METADATA_CLOSE_TAG}`;

  return Option.some<HarnessContextBlock>({
    text,
    digest: createHash("sha256").update(text).digest("hex"),
  });
};
