import type {
  CodingReviewEvent,
  CodingReviewEventsQuery,
  CodingReviewWatchUnavailableReason,
} from "@reintersect/effect/codingReview";
import type { ReviewProgramWatchEvent } from "@reintersect/effect/codingReviewProgram";
import type { ReviewTarget } from "#routes/chatCodingReviewWorkspace";
import { HttpServerResponse } from "@effect/platform";
import { toSSEStream } from "@reintersect/effect";
import { watchReviewProgram } from "@reintersect/effect/codingReviewProgram";
import { VercelSandbox } from "@reintersect/effect/services";
import { Effect, Either, Match, Option, Stream } from "effect";
import { reviewWorkspace } from "#routes/chatCodingReviewWorkspace";

const REVIEW_EVENTS_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
  "X-Accel-Buffering": "no",
  Connection: "keep-alive",
};

const watchUnavailable = (reason: CodingReviewWatchUnavailableReason) =>
  ({ _tag: "Unavailable", reason }) as const;

const reviewEvent = Match.type<ReviewProgramWatchEvent>().pipe(
  Match.tag(
    "Ready",
    ({ partial }): Option.Option<CodingReviewEvent> => Option.some({ _tag: "Watching", partial }),
  ),
  Match.tag(
    "Changed",
    ({ paths, total, git }): Option.Option<CodingReviewEvent> =>
      Option.some({ _tag: "Changed", paths, total, git }),
  ),
  Match.tag("Busy", (): Option.Option<CodingReviewEvent> => Option.some(watchUnavailable("busy"))),
  Match.tag(
    "NoRepository",
    (): Option.Option<CodingReviewEvent> => Option.some(watchUnavailable("noRepository")),
  ),
  Match.tag("Alive", "Expired", (): Option.Option<CodingReviewEvent> => Option.none()),
  Match.exhaustive,
);

const watchReview = (provider: VercelSandbox, { sandboxName, cwd }: ReviewTarget) =>
  Stream.unwrapScoped(
    provider.getSandboxWithoutResume(sandboxName).pipe(
      Effect.map((sandbox) =>
        watchReviewProgram(sandbox, cwd).pipe(
          Stream.takeUntil(({ _tag }) => _tag === "Expired"),
          Stream.filterMap(reviewEvent),
        ),
      ),
    ),
  ).pipe(
    Stream.catchTags({
      VercelSandboxNotFoundError: () => Stream.make(watchUnavailable("sandboxNotRunning")),
      VercelSandboxConflictError: () => Stream.make(watchUnavailable("sandboxNotRunning")),
    }),
    Stream.catchAll((error) =>
      Stream.drain(
        Stream.fromEffect(
          Effect.logWarning("The review watch ended early").pipe(
            Effect.annotateLogs({ errorTag: error._tag }),
          ),
        ),
      ),
    ),
    Stream.takeUntil(({ _tag }) => _tag === "Unavailable"),
  );

export const codingReviewEvents = Effect.fn("chat.codingReviewEvents")(function* (
  conversationId: string,
  query: CodingReviewEventsQuery,
) {
  const workspace = yield* reviewWorkspace(conversationId, query.repositoryId);
  const provider = yield* VercelSandbox;
  const events = Either.match(workspace, {
    onLeft: (): Stream.Stream<CodingReviewEvent> => Stream.make(watchUnavailable("noRepository")),
    onRight: ({ state, sandboxName, repository }): Stream.Stream<CodingReviewEvent> =>
      state === "Running"
        ? watchReview(provider, { sandboxName, cwd: repository.localPath })
        : Stream.make(watchUnavailable("sandboxNotRunning")),
  });

  return HttpServerResponse.stream(toSSEStream(events), {
    contentType: "text/event-stream",
    headers: REVIEW_EVENTS_HEADERS,
  });
});
