import { PrismaService } from "@reintersect/database";
import { VercelSandbox } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export const clearHarnessCredentialRules = Effect.fn("harness.clearCredentialRules")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const vercel = yield* VercelSandbox;

  const sandbox = yield* db.memberAgentConversationCodingSandbox
    .findFirst({
      where: {
        conversationId,
        state: { not: "Expired" },
        conversation: { conversationType: { not: "reintersect" } },
      },
      select: { vercelSandboxName: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(sandbox, {
    onNone: () => Effect.void,
    onSome: ({ vercelSandboxName }) =>
      vercel.getSandboxWithoutResume(vercelSandboxName).pipe(
        Effect.flatMap((wrapper) => wrapper.clearCredentialRules),
        Effect.scoped,
      ),
  });
});
