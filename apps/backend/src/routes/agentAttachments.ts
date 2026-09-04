import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { Duration, Effect, Schema } from "effect";
import { AGENT_ATTACHMENT_CONTENT_EXPIRY, AgentAttachments } from "#services/agentAttachments";
import { AGENT_ATTACHMENT_SOURCES } from "#services/agentAttachmentTypes";

const CONTENT_CACHE_MAX_AGE = Duration.subtract(
  AGENT_ATTACHMENT_CONTENT_EXPIRY,
  Duration.minutes(5),
);
const CONTENT_CACHE_CONTROL = `private, max-age=${Duration.toSeconds(CONTENT_CACHE_MAX_AGE)}`;

const AttachmentSourceSchema = Schema.Literal(...AGENT_ATTACHMENT_SOURCES);
const ReserveSchema = Schema.Struct({
  conversationId: Schema.String,
  userMessageId: Schema.String,
  fileName: Schema.String,
  mimeType: Schema.String,
  fileSize: Schema.Number,
  source: AttachmentSourceSchema,
});
const CompleteSchema = Schema.Struct({ etag: Schema.String });
const FinalizeSchema = Schema.Struct({
  conversationId: Schema.String,
  userMessageId: Schema.String,
  attachmentIds: Schema.Array(Schema.String),
});
const AttachmentIdSchema = Schema.Struct({ id: Schema.String });
const ConversationIdSchema = Schema.Struct({ conversationId: Schema.String });

const statusForError = (error: unknown) => {
  if (typeof error !== "object" || error === null || !("_tag" in error)) return 500;
  if (error._tag === "NotFoundError") return 404;
  if (error._tag === "NotAllowedError" || error._tag === "UnauthorizedError") return 403;
  if (error._tag === "ParseError" || error._tag === "GenericError") return 400;
  if (error._tag === "UnpaidError") return 402;
  return 500;
};

const messageForError = (error: unknown) => {
  const status = statusForError(error);
  if (status === 500) return "Attachment request failed";
  if (typeof error === "object" && error !== null && "message" in error)
    return String(error.message);
  return "Attachment request failed";
};

const respond = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.flatMap((body) => HttpServerResponse.json(body)),
    Effect.catchAll((error) =>
      HttpServerResponse.json(
        { message: messageForError(error) },
        { status: statusForError(error) },
      ).pipe(Effect.orDie),
    ),
  );

const reserve = HttpLayerRouter.route(
  "POST",
  "/agent-attachments/reserve",
  Effect.fn("agentAttachments.route.reserve")((request) =>
    respond(
      Effect.gen(function* () {
        const service = yield* AgentAttachments;
        const actor = yield* service.authenticate(request.headers);
        const { body } = yield* HttpLayerRouter.schemaJson(Schema.Struct({ body: ReserveSchema }));
        return yield* service.reserve({ actor, ...body });
      }),
    ),
  ),
);

const complete = HttpLayerRouter.route(
  "POST",
  "/agent-attachments/:id/complete",
  Effect.fn("agentAttachments.route.complete")((request) =>
    respond(
      Effect.gen(function* () {
        const service = yield* AgentAttachments;
        const actor = yield* service.authenticate(request.headers);
        const { id } = yield* HttpLayerRouter.schemaPathParams(AttachmentIdSchema);
        const { body } = yield* HttpLayerRouter.schemaJson(Schema.Struct({ body: CompleteSchema }));
        return yield* service.complete(id, body.etag, actor);
      }),
    ),
  ),
);

const finalize = HttpLayerRouter.route(
  "POST",
  "/agent-attachments/finalize",
  Effect.fn("agentAttachments.route.finalize")((request) =>
    respond(
      Effect.gen(function* () {
        const service = yield* AgentAttachments;
        const actor = yield* service.authenticate(request.headers);
        const { body } = yield* HttpLayerRouter.schemaJson(Schema.Struct({ body: FinalizeSchema }));
        return yield* service.finalize({ actor, ...body });
      }),
    ),
  ),
);

const cancel = HttpLayerRouter.route(
  "POST",
  "/agent-attachments/:id/cancel",
  Effect.fn("agentAttachments.route.cancel")((request) =>
    respond(
      Effect.gen(function* () {
        const service = yield* AgentAttachments;
        const actor = yield* service.authenticate(request.headers);
        const { id } = yield* HttpLayerRouter.schemaPathParams(AttachmentIdSchema);
        return yield* service.cancel(id, actor);
      }),
    ),
  ),
);

const restore = HttpLayerRouter.route(
  "GET",
  "/agent-attachments/drafts/:conversationId",
  Effect.fn("agentAttachments.route.restore")((request) =>
    respond(
      Effect.gen(function* () {
        const service = yield* AgentAttachments;
        const actor = yield* service.authenticate(request.headers);
        const { conversationId } = yield* HttpLayerRouter.schemaPathParams(ConversationIdSchema);
        return yield* service.restore(conversationId, actor);
      }),
    ),
  ),
);

const download = HttpLayerRouter.route(
  "POST",
  "/agent-attachments/:id/download",
  Effect.fn("agentAttachments.route.download")((request) =>
    respond(
      Effect.gen(function* () {
        const service = yield* AgentAttachments;
        const actor = yield* service.authenticate(request.headers);
        const { id } = yield* HttpLayerRouter.schemaPathParams(AttachmentIdSchema);
        return yield* service.download(id, actor);
      }),
    ),
  ),
);

const content = HttpLayerRouter.route(
  "GET",
  "/agent-attachments/:id/content",
  Effect.fn("agentAttachments.route.content")((request) =>
    Effect.gen(function* () {
      const service = yield* AgentAttachments;
      const actor = yield* service.authenticate(request.headers);
      const { id } = yield* HttpLayerRouter.schemaPathParams(AttachmentIdSchema);
      const url = yield* service.content(id, actor);

      return HttpServerResponse.redirect(url, {
        status: 302,
        headers: { "Cache-Control": CONTENT_CACHE_CONTROL },
      });
    }).pipe(
      Effect.catchAll((error) =>
        Effect.succeed(HttpServerResponse.empty({ status: statusForError(error) })),
      ),
    ),
  ),
);

export const AgentAttachmentRoutes = [
  reserve,
  complete,
  finalize,
  cancel,
  restore,
  download,
  content,
] as const;
