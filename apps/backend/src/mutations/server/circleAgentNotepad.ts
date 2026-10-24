import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  CancelScheduleArgsSchema,
  circleAgentNotepadClientMutators,
  DeleteNoteArgsSchema,
  EditNoteArgsSchema,
} from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const circleAgentNotepadServerMutators = {
  deleteNote: defineServerEffectMutator(
    DeleteNoteArgsSchema,
    Effect.fn("circleAgentNotepad.deleteNote.server")(function* ({ args: { id, surface }, ctx }) {
      const analytics = yield* AnalyticsService;

      const note = yield* circleAgentNotepadClientMutators.deleteNote.effect({
        args: { id, surface },
        ctx,
      });
      const session = analytics.sessionFromCtx(ctx, { circleId: note.teamId ?? undefined });

      yield* defer(
        session.capture("circle_agent_note_deleted", {
          kind: note.kind,
          audience: note.audience,
          author_kind: note.authorKind,
          note_surface: surface,
        }),
      );
    }),
  ),
  editNote: defineServerEffectMutator(
    EditNoteArgsSchema,
    Effect.fn("circleAgentNotepad.editNote.server")(function* ({
      args: { id, text, surface },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      const { changed, ...note } = yield* circleAgentNotepadClientMutators.editNote.effect({
        args: { id, text, surface },
        ctx,
      });
      const session = analytics.sessionFromCtx(ctx, { circleId: note.teamId ?? undefined });

      yield* session
        .capture("circle_agent_note_edited", {
          kind: note.kind,
          audience: note.audience,
          author_kind: note.authorKind,
          note_surface: surface,
        })
        .pipe(
          defer,
          Effect.when(() => changed),
        );
    }),
  ),
  cancelRoutine: defineServerEffectMutator(
    CancelScheduleArgsSchema,
    Effect.fn("circleAgentNotepad.cancelRoutine.server")(function* ({
      args: { id, surface },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const routine = yield* tx
        .run(
          builder.circleAgentRoutine
            .where("id", "=", id)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));
      const { teamId } = yield* circleAgentNotepadClientMutators.cancelRoutine.effect({
        args: { id, surface },
        ctx,
      });
      const { runCount } = yield* routine;
      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* defer(
        session.capture("circle_agent_routine_cancelled", {
          run_count: runCount,
          via: "dashboard",
        }),
      );
    }),
  ),
  cancelWatch: defineServerEffectMutator(
    CancelScheduleArgsSchema,
    Effect.fn("circleAgentNotepad.cancelWatch.server")(function* ({ args: { id, surface }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const watch = yield* tx
        .run(
          builder.circleAgentWatch
            .where("id", "=", id)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));
      const { teamId } = yield* circleAgentNotepadClientMutators.cancelWatch.effect({
        args: { id, surface },
        ctx,
      });
      const { hitCount } = yield* watch;
      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* defer(
        session.capture("circle_agent_watch_cancelled", { hit_count: hitCount, via: "dashboard" }),
      );
    }),
  ),
};
