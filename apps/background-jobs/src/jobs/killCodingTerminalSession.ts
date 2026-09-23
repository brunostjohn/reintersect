import { PrismaService } from "@reintersect/database";
import { terminalTmuxSession } from "@reintersect/effect/codingTerminal";
import { VercelSandbox } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

export const KillCodingTerminalSession = createJob({
  id: "kill-coding-terminal-session",
  payload: Schema.Struct({
    conversationId: Schema.String,
    tabId: Schema.String,
  }),
  run: Effect.fn("jobs.killCodingTerminalSession")(function* ({ conversationId, tabId }) {
    const db = yield* PrismaService;
    const vercel = yield* VercelSandbox;

    const sandbox = yield* db.memberAgentConversationCodingSandbox
      .findUnique({ where: { conversationId }, select: { state: true, vercelSandboxName: true } })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(sandbox) || sandbox.value.state !== "Running") return;

    yield* vercel.getSandboxWithoutResume(sandbox.value.vercelSandboxName).pipe(
      Effect.flatMap((instance) =>
        instance.runCommand({
          command: "tmux",
          args: ["kill-session", "-t", terminalTmuxSession(tabId)],
        }),
      ),
      Effect.flatMap(({ exitCode }) =>
        Effect.logDebug("The terminal session was already gone").pipe(
          Effect.annotateLogs({ conversationId, tabId, exitCode }),
          Effect.when(() => exitCode !== 0),
        ),
      ),
      Effect.catchTags({
        VercelSandboxNotFoundError: () => Effect.void,
        VercelSandboxConflictError: () => Effect.void,
      }),
    );
  }, Effect.scoped),
});
