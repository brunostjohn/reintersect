import type { EffectToolFn } from "@reintersect/effect/ai";
import type { FinishedActionOutcome } from "./ledgerTypes";
import type { CircleAgentModeTraits } from "./modes";
import { Tool } from "@effect/ai";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { TeamBookmarkHrefSchema, TeamBookmarkNameSchema } from "@reintersect/effect/schema";
import { AnalyticsService, ConnectorResources, CurrentUser } from "@reintersect/effect/services";
import { teamBookmarkClientMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Array, Effect, Either, Option, Order, Schema } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { SearchSyncScheduler } from "#services/searchSync";
import { CircleAgentWriteLedger } from "./ledgerTypes";
import { allowsWrite } from "./modes";
import { bindPinnedBookmark } from "./pinReference";
import { CircleAgentToolTurn } from "./toolkitTypes";
import { MAX_CIRCLE_WRITES } from "./writeLedger";

export const PIN_LIMIT_MESSAGE = `You may pin up to ${MAX_CIRCLE_WRITES.bookmark} links per turn, and this turn already tried ${MAX_CIRCLE_WRITES.bookmark}, so nothing was pinned. Say so in your reply.`;

const PIN_FAILED_MESSAGE =
  "The link could not be pinned because of an internal error. Say plainly that pinning failed.";

interface PinOfferOptions {
  readonly traits: CircleAgentModeTraits;
  readonly pin: boolean;
}

export const pinToCircleOffered = ({ traits, pin }: PinOfferOptions) =>
  pin && allowsWrite(traits, "bookmark");

export const PinToCircle = Tool.make("PinToCircle", {
  description: `Pin a link to this circle's bookmarks so everyone in the circle can find it later. Use it only when the person asking wants a link pinned, bookmarked or saved for the circle. It adds the link at the end of the bookmarks. Your reply must say what you pinned. You can pin up to ${MAX_CIRCLE_WRITES.bookmark} links per turn.`,
  parameters: {
    name: Schema.propertySignature(TeamBookmarkNameSchema).annotations({
      description:
        "A short name for the bookmark, one line of at most 120 characters, such as Rollback runbook.",
    }),
    url: Schema.propertySignature(TeamBookmarkHrefSchema).annotations({
      description: "The full http or https address to pin, at most 2048 characters.",
    }),
  },
  success: Schema.Struct({
    pinned: Schema.Literal(true).annotations({ description: "The link is now pinned." }),
    bookmarkId: Schema.String.annotations({ description: "The new bookmark's id." }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [
    CurrentUser,
    PrismaService,
    ServerZero,
    AnalyticsService,
    ConnectorResources,
    SearchSyncScheduler,
    CircleAgentToolTurn,
    CircleAgentWriteLedger,
  ],
})
  .annotate(Tool.Title, "Pin to circle")
  .annotate(InvocationStatus, { invoking: "Pinning a link", invoked: "Pinned a link" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const refused = (message: string) => new ToolExecutionFailedError({ guidance: message, message });

interface AddPinnedBookmarkOptions {
  readonly name: string;
  readonly url: string;
}

const addPinnedBookmark = Effect.fn("circleAgent.pin.add")(function* ({
  name,
  url,
}: AddPinnedBookmarkOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;
  const analytics = yield* AnalyticsService;
  const member = yield* CurrentUser;
  const { circleId } = yield* CircleAgentToolTurn;

  const bookmarkId = createId();
  const siblings = yield* db.teamBookmark.findMany({
    where: { teamId: circleId, parentId: null },
    select: { position: true },
  });
  const lastPosition = Array.match(
    Array.map(siblings, ({ position }) => position),
    {
      onEmpty: () => null,
      onNonEmpty: Array.max(Order.string),
    },
  );

  yield* zero.runMutator(teamBookmarkClientMutators.add, {
    args: {
      id: bookmarkId,
      teamId: circleId,
      parentId: null,
      kind: "link",
      name,
      href: url,
      emoji: null,
      position: generateKeyBetween(lastPosition, null),
    },
    ctx: member,
  });
  yield* bindPinnedBookmark({ bookmarkId, href: url, member });
  yield* analytics.forSubject({ circleId, ...member }).capture("circle_bookmark_added", {
    target_circle_id: circleId,
    bookmark_id: bookmarkId,
    kind: "link",
    emoji_kind: "none",
    in_folder: false,
    origin: "circle_agent",
    $insert_id: `circle-bookmark-added-${bookmarkId}`,
  });

  return bookmarkId;
});

const pinOutcome = (
  attempt: Either.Either<string, string>,
  { name, url }: AddPinnedBookmarkOptions,
): FinishedActionOutcome =>
  Either.match(attempt, {
    onRight: () => ({
      status: "succeeded",
      targetUrl: Option.some(url),
      targetRef: Option.some(name),
      failureCategory: Option.none(),
    }),
    onLeft: () => ({
      status: "failed",
      targetUrl: Option.none(),
      targetRef: Option.none(),
      failureCategory: Option.some("rejected"),
    }),
  });

export const PinToCircleLive = Effect.fn("circleAgent.PinToCircleLive")(function* (
  params: Tool.Parameters<typeof PinToCircle>,
): EffectToolFn<typeof PinToCircle> {
  const ledger = yield* CircleAgentWriteLedger;

  const admitted = yield* withSafeToolFailure(
    ledger.admit({ kind: "bookmark", toolName: PinToCircle.name }),
  );

  if (Option.isNone(admitted)) return yield* refused(PIN_LIMIT_MESSAGE);

  const attempt = yield* addPinnedBookmark(params).pipe(
    Effect.map((bookmarkId) => Either.right(bookmarkId)),
    Effect.catchTags({
      NotAllowedException: ({ message }) => Effect.succeed(Either.left(message)),
      InvalidArgumentException: ({ message }) => Effect.succeed(Either.left(message)),
    }),
    Effect.catchAll((cause) =>
      Effect.logError("Circle agent pin failed", { cause }).pipe(
        Effect.as(Either.left(PIN_FAILED_MESSAGE)),
      ),
    ),
  );

  yield* ledger.finish({ actionId: admitted.value, outcome: pinOutcome(attempt, params) });
  yield* Effect.annotateCurrentSpan({ "circle_agent.pinned": Either.isRight(attempt) });

  return yield* Either.match(attempt, {
    onLeft: (message) => Effect.fail(refused(message)),
    onRight: (bookmarkId) => Effect.succeed({ pinned: true as const, bookmarkId }),
  });
});
