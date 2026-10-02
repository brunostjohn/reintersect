import type { HarnessTaskOutput, HarnessTaskOutputChunk, SandboxFileSlice } from "./types";
import { Buffer } from "node:buffer";
import { redactExactValues, trailingSecretPrefixLength } from "@reintersect/effect/utils";
import { Array, Option, pipe, String } from "effect";
import { utf8Prefix } from "#services/codingCommandOutput";
import { SANDBOX_WORKSPACE_DIR } from "#services/codingWorkspaceTypes";

export const HARNESS_TASK_OUTPUT_LIMIT = 1024 * 1024;

export const HARNESS_TASK_OUTPUT_TRUNCATED = "\n[Output truncated after 1 MB]\n";

const ACTIVITY_LENGTH_LIMIT = 80;

const CLAUDE_SANDBOX_TEMP_DIRECTORY = "/tmp/claude-1000";

const CLAUDE_TASK_OUTPUT_ROOT = `${CLAUDE_SANDBOX_TEMP_DIRECTORY}/${SANDBOX_WORKSPACE_DIR.replace(/[^A-Za-z0-9]/gu, "-")}`;

const ANSI_ESCAPE = new RegExp(`${globalThis.String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, "gu");

const NUL = globalThis.String.fromCharCode(0);

interface ClaudeTaskOutputPathOptions {
  readonly sessionId: string;
  readonly taskId: string;
}

export const claudeTaskOutputPath = ({ sessionId, taskId }: ClaudeTaskOutputPathOptions) =>
  `${CLAUDE_TASK_OUTPUT_ROOT}/${sessionId}/tasks/${taskId}.output`;

export const emptyTaskOutput = (path: string): HarnessTaskOutput => ({
  path,
  offset: 0,
  storedBytes: 0,
  nextCursor: 1,
  carry: "",
  truncated: false,
});

export const activityLine = (text: string) => {
  const line = text.replace(ANSI_ESCAPE, "").replace(/\s+/gu, " ").trim();
  const characters = Array.fromIterable(line);

  return characters.length > ACTIVITY_LENGTH_LIMIT
    ? `${characters.slice(0, ACTIVITY_LENGTH_LIMIT - 1).join("")}…`
    : line;
};

export const lastOutputLine = (content: string) =>
  pipe(content.split("\n"), Array.map(activityLine), Array.filter(String.isNonEmpty), Array.last);

interface NextTaskOutputOptions {
  readonly output: HarnessTaskOutput;
  readonly slice: SandboxFileSlice;
  readonly secrets: ReadonlyArray<string>;
  readonly final: boolean;
}

export const nextTaskOutput = ({ output, slice, secrets, final }: NextTaskOutputOptions) => {
  const redacted = redactExactValues(output.carry + slice.content.replaceAll(NUL, ""), secrets);
  const held = final ? 0 : trailingSecretPrefixLength(redacted, secrets);
  const safe = redacted.slice(0, redacted.length - held);
  const stored = utf8Prefix(safe, HARNESS_TASK_OUTPUT_LIMIT - output.storedBytes);
  const truncated = stored.length < safe.length;
  const contents = Array.filter(
    truncated ? [stored, HARNESS_TASK_OUTPUT_TRUNCATED] : [stored],
    String.isNonEmpty,
  );
  const chunks = Array.map(
    contents,
    (content, index): HarnessTaskOutputChunk => ({ cursor: output.nextCursor + index, content }),
  );

  return {
    chunks,
    lastLine: lastOutputLine(stored),
    output: {
      ...output,
      offset: output.offset + slice.size,
      storedBytes: output.storedBytes + Buffer.byteLength(stored),
      nextCursor: output.nextCursor + chunks.length,
      carry: redacted.slice(redacted.length - held),
      truncated,
    },
  };
};

export const hasUnreadOutput = (output: Option.Option<HarnessTaskOutput>) =>
  Option.exists(output, ({ truncated }) => !truncated);
