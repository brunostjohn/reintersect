import { randomBytes } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export const ensureCodingPreviewSecret = Effect.fn("codingPreview.ensureSecret")(function* (
  sandboxId: string,
) {
  const db = yield* PrismaService;

  const ingressSecret = yield* Effect.sync(() => randomBytes(32).toString("base64url"));
  yield* db.memberAgentConversationCodingSandboxSecret.createMany({
    data: [{ sandboxId, ingressSecret }],
    skipDuplicates: true,
  });
});
