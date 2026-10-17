import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import { CodingWorkspace } from "#services/codingWorkspace";

export const SaveCodingCaches = createJob({
  id: "save-coding-caches",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({
    conversationId: Schema.String,
    memberId: Schema.String,
    orgId: Schema.String,
    userId: Schema.String,
  }),
  run: Effect.fn("jobs.saveCodingCaches")(function* ({ conversationId, memberId, orgId, userId }) {
    const db = yield* PrismaService;
    const workspace = yield* CodingWorkspace;

    const conversation = yield* db.memberAgentConversation
      .findUnique({ where: { id: conversationId }, select: conversationTurnStateSelect })
      .pipe(Effect.map(Option.fromNullable));
    if (
      Option.isNone(conversation) ||
      conversationTurnState(conversation.value).ongoingStreamId !== null
    ) {
      return;
    }

    const sandbox = yield* db.memberAgentConversationCodingSandbox
      .findUnique({ where: { conversationId }, select: { id: true, state: true } })
      .pipe(Effect.map(Option.fromNullable));
    if (Option.isNone(sandbox) || sandbox.value.state !== "Running") return;

    const repositories = yield* db.memberAgentConversationCodingRepository.findMany({
      where: { sandboxId: sandbox.value.id, cacheBypassed: false },
      select: { githubRepositoryId: true },
    });

    yield* Effect.forEach(
      repositories,
      ({ githubRepositoryId }) => workspace.saveRepositoryCaches(githubRepositoryId),
      { discard: true },
    ).pipe(
      Effect.provideService(CurrentUser, { memberId, orgId, userId }),
      Effect.provideService(CodingConversationContext, { conversationId }),
    );
  }, Effect.scoped),
});
