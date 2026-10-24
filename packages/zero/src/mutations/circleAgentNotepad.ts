import type { SessionCtx } from "#helpers/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  type CircleAgentNoteAudience,
  type CircleAgentNoteKind,
  Cuid2Schema,
  NoteTextSchema,
} from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { readableNote } from "#helpers/circleAgentNotepad";
import { isTeamMemberByTeamId } from "#helpers/teamMember";
import { requireWorkspaceAdmin } from "#mutations/org";

export const NotepadSurfaceSchema = Schema.Literal(
  "about_panel",
  "circle_settings",
  "workspace_settings",
);

export type NotepadSurface = typeof NotepadSurfaceSchema.Type;

export const DeleteNoteArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  surface: NotepadSurfaceSchema,
});

export const EditNoteArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  text: NoteTextSchema,
  surface: NotepadSurfaceSchema,
});

export const CancelScheduleArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  surface: NotepadSurfaceSchema,
});

interface NoteSummarySource {
  readonly id: string;
  readonly audience: CircleAgentNoteAudience;
  readonly kind: CircleAgentNoteKind;
  readonly authorKind: "agent" | "member";
  readonly teamId?: string | null;
  readonly anchorTeamId?: string | null;
}

interface ScheduleSummarySource {
  readonly id: string;
  readonly teamId: string;
  readonly createdByMemberId?: string | null;
}

interface RequireCancellableOptions {
  readonly ctx: SessionCtx;
  readonly schedule: ScheduleSummarySource;
}

const noteSummary = ({
  id,
  audience,
  kind,
  authorKind,
  teamId,
  anchorTeamId,
}: NoteSummarySource) => ({
  id,
  audience,
  kind,
  authorKind,
  teamId: teamId ?? null,
  anchorTeamId: anchorTeamId ?? null,
});

const scheduleSummary = ({ id, teamId, createdByMemberId }: ScheduleSummarySource) => ({
  id,
  teamId,
  createdByMemberId: createdByMemberId ?? null,
});

const findReadableNote = Effect.fn("circleAgentNotepad.findReadableNote.client")(function* (
  ctx: SessionCtx,
  id: string,
) {
  const tx = yield* TransactionService;

  return yield* tx.run(readableNote(ctx)(builder.circleAgentNote.where("id", "=", id)).one()).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new NotAllowedException({ message: "That note isn't available." })),
    ),
  );
});

const requireCancellable = Effect.fn("circleAgentNotepad.requireCancellable.client")(function* ({
  ctx,
  schedule: { teamId, createdByMemberId },
}: RequireCancellableOptions) {
  const tx = yield* TransactionService;

  if (createdByMemberId === ctx.memberId) return;

  const circleMember = yield* tx.run(
    isTeamMemberByTeamId(
      ctx,
      teamId,
    )(builder.teamMember)
      .where(({ cmp, or }) =>
        or(cmp("joinedAt", "IS NOT", null), cmp("role", "owner"), cmp("role", "admin")),
      )
      .one(),
  );

  if (circleMember !== undefined) return;

  yield* requireWorkspaceAdmin(ctx).pipe(
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(
        new NotAllowedException({
          message: "Only its creator, circle members and workspace admins can stop this.",
        }),
      ),
    ),
  );
});

export const circleAgentNotepadClientMutators = {
  deleteNote: defineEffectMutator(
    DeleteNoteArgsSchema,
    Effect.fn("circleAgentNotepad.deleteNote.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      const note = yield* findReadableNote(ctx, id);

      yield* tx.mutate.circleAgentNote.delete({ id });

      return noteSummary(note);
    }),
  ),
  editNote: defineEffectMutator(
    EditNoteArgsSchema,
    Effect.fn("circleAgentNotepad.editNote.client")(function* ({ args: { id, text }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const note = yield* findReadableNote(ctx, id);
      const changed = note.text !== text;

      yield* tx.mutate.circleAgentNote
        .update({
          id,
          text,
          authorKind: "member",
          authorMemberId: ctx.memberId,
          editedAt: now,
          updatedAt: now,
        })
        .pipe(Effect.when(() => changed));

      return { ...noteSummary(note), changed };
    }),
  ),
  cancelRoutine: defineEffectMutator(
    CancelScheduleArgsSchema,
    Effect.fn("circleAgentNotepad.cancelRoutine.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      const routine = yield* tx
        .run(
          builder.circleAgentRoutine
            .where("id", "=", id)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(new NotAllowedException({ message: "That routine isn't available." })),
          ),
        );

      yield* requireCancellable({ ctx, schedule: routine });

      yield* tx.mutate.circleAgentRoutine.delete({ id });

      return scheduleSummary(routine);
    }),
  ),
  cancelWatch: defineEffectMutator(
    CancelScheduleArgsSchema,
    Effect.fn("circleAgentNotepad.cancelWatch.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      const watch = yield* tx
        .run(
          builder.circleAgentWatch
            .where("id", "=", id)
            .where("organizationId", "=", ctx.orgId)
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(new NotAllowedException({ message: "That watch isn't available." })),
          ),
        );

      yield* requireCancellable({ ctx, schedule: watch });

      yield* tx.mutate.circleAgentWatch.delete({ id });

      return scheduleSummary(watch);
    }),
  ),
};
