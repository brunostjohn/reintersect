import type { ExecuteSystemEventData } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { executeCallsSection, loadExecuteCalls } from "./callsSection";
import { callWindowSection, loadCallWindow } from "./callWindow";
import { ExecuteBriefUnavailableError } from "./errors";
import { loadPostBrief } from "./postBrief";
import { briefText, personLabel } from "./text";
import { loadVoiceMemoWindow, voiceMemoWindowSection } from "./voiceMemoWindow";

export interface RenderExecuteBriefOptions {
  readonly conversationId: string;
  readonly owner: { readonly memberId: string; readonly orgId: string };
  readonly event: {
    readonly id: string;
    readonly actorId: string | null;
    readonly createdAt: Date;
  };
  readonly data: ExecuteSystemEventData;
}

export const renderExecuteBrief = Effect.fn("ai.execute.renderBrief")(function* ({
  conversationId,
  owner,
  event,
  data,
}: RenderExecuteBriefOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "gen_ai.conversation.id": conversationId,
    "reintersect.post.id": data.postId,
  });

  const brief = yield* loadPostBrief({
    owner,
    postId: data.postId,
    asOf: event.createdAt,
    focusReplyId: data.focusReplyId,
    note: data.note,
    requesterMemberId: event.actorId,
  }).pipe(
    Effect.catchTag("PostBriefUnavailableError", ({ postId, reason }) =>
      Effect.fail(new ExecuteBriefUnavailableError({ conversationId, postId, reason })),
    ),
  );

  const requester = Effect.transposeMapOption(Option.fromNullable(event.actorId), (actorId) =>
    db.member
      .findUnique({
        where: { id: actorId },
        select: { user: { select: { firstName: true, lastName: true } } },
      })
      .pipe(Effect.map(Option.fromNullable)),
  ).pipe(Effect.map((row) => personLabel(Option.getOrUndefined(Option.flatten(row))?.user)));
  const task = Option.map(Option.fromNullable(data.note), (document) =>
    briefText(agentDocToMarkdown(document as JSONContent))
      .replace(/\s+/g, " ")
      .trim(),
  );

  const callSection = yield* Effect.transposeMapOption(Option.fromNullable(data.call), (window) =>
    Effect.all([loadCallWindow({ window, postId: data.postId }), requester]).pipe(
      Effect.map(([lines, requesterName]) =>
        Option.map(lines, (loaded) =>
          callWindowSection({ requester: requesterName, task, window, lines: loaded }),
        ),
      ),
    ),
  ).pipe(Effect.map(Option.flatten));

  const voiceMemoSection = yield* Effect.transposeMapOption(
    Option.fromNullable(data.voiceMemo),
    (window) =>
      Effect.all([loadVoiceMemoWindow({ window, postId: data.postId }), requester]).pipe(
        Effect.map(([lines, requesterName]) =>
          Option.map(lines, (loaded) =>
            voiceMemoWindowSection({ requester: requesterName, task, window, lines: loaded }),
          ),
        ),
      ),
  ).pipe(Effect.map(Option.flatten));

  const callsSection = yield* loadExecuteCalls({ postId: data.postId, asOf: event.createdAt }).pipe(
    Effect.map(({ calls, total }) =>
      Option.map(
        Option.liftPredicate(total, (count) => count > 0),
        () => executeCallsSection({ postId: data.postId, calls, total }),
      ),
    ),
    Effect.catchAll((cause) =>
      Effect.logWarning("Could not list the conversation's calls for the brief", { cause }).pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
  );

  return [
    brief,
    ...Option.toArray(callSection),
    ...Option.toArray(voiceMemoSection),
    ...Option.toArray(callsSection),
  ].join("\n\n");
});
