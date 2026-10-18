import type {
  AdvanceHarnessCursorOptions,
  CreateHarnessSessionOptions,
  IssueHarnessRecallTokenOptions,
  RecordHarnessBackupOptions,
  RecordHarnessContextDigestOptions,
  RecordHarnessToolSpecsOptions,
  SaveHarnessResumeStateOptions,
} from "./harnessSessionTypes";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Option } from "effect";

export class HarnessSessions extends Effect.Service<HarnessSessions>()(
  "@reintersect/background-jobs/HarnessSessions",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;

      const sessions = db.memberAgentConversationHarnessSession;

      return {
        load: Effect.fn("harnessSessions.load")((conversationId: string) =>
          sessions.findUnique({ where: { conversationId } }).pipe(Effect.map(Option.fromNullable)),
        ),
        create: Effect.fn("harnessSessions.create")(
          ({ conversationId, instructions, toolSpecs }: CreateHarnessSessionOptions) =>
            sessions.create({ data: { conversationId, instructions, toolSpecs } }),
        ),
        saveResumeState: Effect.fn("harnessSessions.saveResumeState")(
          ({ conversationId, resumeState }: SaveHarnessResumeStateOptions) =>
            sessions
              .updateMany({
                where: { conversationId },
                data: { resumeState: Option.getOrElse(resumeState, () => Prisma.DbNull) },
              })
              .pipe(Effect.asVoid),
        ),
        advanceCursor: Effect.fn("harnessSessions.advanceCursor")(
          ({ conversationId, deliveredThrough }: AdvanceHarnessCursorOptions) =>
            sessions
              .updateMany({ where: { conversationId }, data: { deliveredThrough } })
              .pipe(Effect.asVoid),
        ),
        recordContextDigest: Effect.fn("harnessSessions.recordContextDigest")(
          ({ conversationId, contextDigest }: RecordHarnessContextDigestOptions) =>
            sessions
              .updateMany({ where: { conversationId }, data: { contextDigest } })
              .pipe(Effect.asVoid),
        ),
        recordToolSpecs: Effect.fn("harnessSessions.recordToolSpecs")(
          ({ conversationId, toolSpecs }: RecordHarnessToolSpecsOptions) =>
            sessions
              .updateMany({ where: { conversationId }, data: { toolSpecs } })
              .pipe(Effect.asVoid),
        ),
        recordBackup: Effect.fn("harnessSessions.recordBackup")(
          ({ conversationId, backupKey, backupAt }: RecordHarnessBackupOptions) =>
            sessions
              .updateMany({ where: { conversationId }, data: { backupKey, backupAt } })
              .pipe(Effect.map(({ count }) => count > 0)),
        ),
        issueRecallToken: Effect.fn("harnessSessions.issueRecallToken")(
          ({ conversationId, memberId, tokenHash, expiresAt }: IssueHarnessRecallTokenOptions) =>
            sessions
              .updateMany({
                where: { conversationId },
                data: {
                  recallTokenHash: tokenHash,
                  recallTokenMemberId: memberId,
                  recallTokenExpiresAt: expiresAt,
                },
              })
              .pipe(Effect.asVoid),
        ),
        revokeRecallToken: Effect.fn("harnessSessions.revokeRecallToken")(
          (conversationId: string) =>
            sessions
              .updateMany({
                where: { conversationId },
                data: {
                  recallTokenHash: null,
                  recallTokenMemberId: null,
                  recallTokenExpiresAt: null,
                },
              })
              .pipe(Effect.asVoid),
        ),
        startFresh: Effect.fn("harnessSessions.startFresh")((conversationId: string) =>
          sessions
            .updateMany({
              where: { conversationId },
              data: {
                harnessSessionId: createId(),
                resumeState: Prisma.DbNull,
                contextDigest: null,
                backupKey: null,
                backupAt: null,
              },
            })
            .pipe(Effect.asVoid),
        ),
      };
    }),
  },
) {}
