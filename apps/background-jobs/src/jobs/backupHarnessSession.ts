import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import { BackupHarnessSessionDefinition } from "#jobDefinitions/backupHarnessSession";
import { implementJob } from "#lib/jobs/index";
import { HarnessSessionBackup } from "#services/harnessSessionBackup";

const HarnessConversationType = Schema.Literal("claudeCode", "codex");

export const BackupHarnessSession = implementJob(BackupHarnessSessionDefinition, {
  run: Effect.fn("jobs.backupHarnessSession")(function* ({ conversationId }) {
    const db = yield* PrismaService;
    const harnessBackup = yield* HarnessSessionBackup;

    const conversation = yield* db.memberAgentConversation
      .findUnique({
        where: { id: conversationId },
        select: { organizationId: true, conversationType: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(conversation)) return;

    const { organizationId, conversationType } = conversation.value;

    if (!Schema.is(HarnessConversationType)(conversationType)) return;

    const outcome = yield* harnessBackup.backup({
      conversationId,
      organizationId,
      kind: conversationType,
    });

    yield* Effect.annotateCurrentSpan({ "harness.backup.outcome": outcome });
  }, Effect.provide(HarnessSessionBackup.Default)),
});
