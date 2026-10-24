import type { QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import {
  CIRCLE_NOTE_ACTIVE_CAP,
  CIRCLE_ROUTINE_CAP,
  CIRCLE_WATCH_CAP,
  WORKSPACE_NOTE_ACTIVE_CAP,
} from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { readableNote, readableRoutine, readableWatch } from "#helpers/circleAgentNotepad";
import { PaginationDir, paginate } from "#helpers/index";

const CIRCLE_NOTES_LIMIT = CIRCLE_NOTE_ACTIVE_CAP + WORKSPACE_NOTE_ACTIVE_CAP;

const CreatedAtStart = Schema.NullOr(
  Schema.Struct({ id: Schema.String, createdAt: Schema.Number }),
);

const PageArgs = Schema.Struct({ limit: Schema.Number, dir: PaginationDir, start: CreatedAtStart });

const TeamIdArgs = Schema.Struct({ teamId: Schema.String });

const RowArgs = Schema.Struct({ id: Schema.String });

const activeNotes = (ctx: SessionCtx) =>
  readableNote(ctx)(builder.circleAgentNote)
    .where("status", "=", "active")
    .related("team")
    .related("anchorTeam")
    .related("anchorMember", (member) => member.related("user"))
    .related("authorMember", (member) => member.related("user"))
    .related("requestedByMember", (member) => member.related("user"));

const listedRoutines = (ctx: SessionCtx) =>
  readableRoutine(ctx)(builder.circleAgentRoutine)
    .related("team")
    .related("createdByMember", (member) => member.related("user"));

const listedWatches = (ctx: SessionCtx) =>
  readableWatch(ctx)(builder.circleAgentWatch)
    .related("team")
    .related("createdByMember", (member) => member.related("user"));

export const circleAgentNotepadQueries = {
  circleNotes: defineQuery(TeamIdArgs, ({ args: { teamId }, ctx }) =>
    activeNotes(ctx)
      .where(({ and, cmp, or }) =>
        or(
          and(cmp("audience", "=", "circle"), cmp("teamId", "=", teamId)),
          and(cmp("audience", "=", "workspace"), cmp("anchorTeamId", "=", teamId)),
        ),
      )
      .orderBy("createdAt", "desc")
      .limit(CIRCLE_NOTES_LIMIT),
  ),
  workspaceNotesPage: defineQuery(PageArgs, ({ args: { limit, dir, start }, ctx }) =>
    paginate(activeNotes(ctx).where("audience", "=", "workspace"), {
      limit,
      dir,
      start,
      orderBy: ["createdAt", "id"],
    }),
  ),
  noteRow: defineQuery(RowArgs, ({ args: { id }, ctx }) =>
    activeNotes(ctx).where("id", "=", id).one(),
  ),
  circleRoutines: defineQuery(TeamIdArgs, ({ args: { teamId }, ctx }) =>
    listedRoutines(ctx)
      .where("teamId", "=", teamId)
      .orderBy("createdAt", "asc")
      .limit(CIRCLE_ROUTINE_CAP),
  ),
  circleWatches: defineQuery(TeamIdArgs, ({ args: { teamId }, ctx }) =>
    listedWatches(ctx)
      .where("teamId", "=", teamId)
      .orderBy("createdAt", "asc")
      .limit(CIRCLE_WATCH_CAP),
  ),
};

export const proactiveReadQueries = {
  mine: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.memberProactiveReadGrant
      .where("memberId", "=", ctx.memberId)
      .where("organizationId", "=", ctx.orgId),
  ),
};

export type CircleAgentNoteRow = QueryResultType<
  typeof circleAgentNotepadQueries.circleNotes
>[number];
export type CircleAgentRoutineRow = QueryResultType<
  typeof circleAgentNotepadQueries.circleRoutines
>[number];
export type CircleAgentWatchRow = QueryResultType<
  typeof circleAgentNotepadQueries.circleWatches
>[number];
export type ProactiveReadGrantRow = QueryResultType<typeof proactiveReadQueries.mine>[number];
