import type { TurnUser } from "#ai/agentTurnContext";
import type { SandboxFileSlice } from "#ai/harness/activity/index";
import { Buffer } from "node:buffer";
import { HarnessSandboxUnavailableError } from "@reintersect/effect/errors";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, pipe } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingWorkspace } from "#services/codingWorkspace";
import { shellQuote } from "#services/codingWorkspaceHelpers";

const READ_LIMIT_BYTES = 256 * 1024;

const UTF8_LOOKBACK = 4;

const isContinuationByte = (byte: number) => byte >= 0x80 && byte < 0xc0;

const sequenceLength = (lead: number) =>
  Match.value(lead).pipe(
    Match.when(
      (byte) => byte >= 0xf0,
      () => 4,
    ),
    Match.when(
      (byte) => byte >= 0xe0,
      () => 3,
    ),
    Match.when(
      (byte) => byte >= 0xc0,
      () => 2,
    ),
    Match.orElse(() => 1),
  );

const completeLength = (bytes: Uint8Array) =>
  pipe(
    Array.range(Math.max(0, bytes.length - UTF8_LOOKBACK), bytes.length - 1),
    Array.findLast((index) => !isContinuationByte(bytes.at(index) ?? 0)),
    Option.filter((index) => index + sequenceLength(bytes.at(index) ?? 0) > bytes.length),
    Option.getOrElse(() => bytes.length),
  );

const sandboxFileSlice = (base64: string) => {
  const bytes = Buffer.from(base64.trim(), "base64");
  const size = completeLength(bytes);

  return { content: bytes.subarray(0, size).toString("utf8"), size };
};

const readCommand = (path: string, fromByte: number) =>
  `tail -c +${fromByte + 1} -- ${shellQuote(path)} 2>/dev/null | head -c ${READ_LIMIT_BYTES} | base64 -w 0`;

export interface SandboxFileReaderOptions {
  readonly conversationId: string;
  readonly user: TurnUser;
}

export const leasedSandboxFileReader = Effect.fn("ai.harness.sandboxFileReader")(function* ({
  conversationId,
  user,
}: SandboxFileReaderOptions) {
  const workspace = yield* CodingWorkspace;

  const { wrapper } = yield* workspace.sandbox().pipe(
    Effect.provideService(CurrentUser, user),
    Effect.provideService(CodingConversationContext, { conversationId }),
    Effect.catchTag("CodingEnvironmentUnavailableError", ({ message }) =>
      Effect.fail(new HarnessSandboxUnavailableError({ message })),
    ),
  );

  return (path: string, fromByte: number) =>
    wrapper
      .executeCommand({ command: readCommand(path, fromByte) })
      .pipe(Effect.map(({ stdout }) => sandboxFileSlice(stdout)));
});

export const readNoSandboxFile = () => Effect.succeed<SandboxFileSlice>({ content: "", size: 0 });
