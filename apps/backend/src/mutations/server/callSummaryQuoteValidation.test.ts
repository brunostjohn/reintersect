import type { CallDebrief, CallSummary } from "@reintersect/calls";
import type { QuoteCallSummarySource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { makeCallSummaryQuoteNode } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Equal, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { commentServerMutators } from "#mutations/server/comment";
import { validateQuotes } from "#mutations/server/quoteValidation";
import { seedCall } from "#routes/calls/callTestFixtures";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const SUMMARY_AT = new Date("2025-09-29T10:00:00Z");

const LATER_SUMMARY_AT = new Date("2099-01-01T00:00:00Z");

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Northwind pricing and security review",
  overview: { text: "Northwind walked through pricing and the SOC 2 timeline.", cites: ["s1"] },
  purposes: ["assess"],
  counterpart: { name: "Northwind" },
  nextSteps: [{ text: "Send the SOC 2 report.", owner: "g1", due: null, cites: ["s4"] }],
  topics: [
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        {
          _tag: "figure",
          label: "Seat price",
          value: "$18 per seat per month",
          statedBy: "g1",
          cites: ["s2"],
        },
        {
          _tag: "claim",
          text: "Northwind is SOC 2 Type II certified.",
          statedBy: "g1",
          cites: ["s3"],
        },
      ],
    },
  ],
};

const DEBRIEF: CallDebrief = {
  schemaVersion: 1,
  lede: { text: "Pricing moved up since the intro call.", cites: ["s2"] },
  annotations: [],
  carried: [
    {
      memoryId: "pilotpricing",
      side: "them",
      text: "Alex will share the pilot pricing by Friday.",
      due: null,
      overdue: false,
      source: { callId: null, at: new Date("2025-09-01T00:00:00Z") },
    },
  ],
};

interface SeedSummaryOptions {
  readonly summary?: CallSummary | null;
  readonly summaryAt?: Date;
  readonly postId?: string;
  readonly teamId?: string;
}

const seedSummary = Effect.fn("test.seedSummary")(function* ({
  summary = SUMMARY,
  summaryAt = SUMMARY_AT,
  ...placement
}: SeedSummaryOptions = {}) {
  const db = yield* PrismaService;

  const call = yield* seedCall({ callId: createId(), status: "ended", ...placement });

  yield* db.call.update({
    where: { id: call.id },
    data: summary === null ? {} : { summary, summaryAt },
  });
  yield* db.callDebrief.create({
    data: {
      callId: call.id,
      organizationId: REINTERSECT_ORG_ID,
      teamId: call.teamId,
      debrief: DEBRIEF,
      promptVersion: "test",
    },
  });

  const team = yield* db.team.findUniqueOrThrow({
    where: { id: call.teamId },
    select: { slug: true },
  });

  return { callId: call.id, postId: call.postId, teamSlug: team.slug };
});

type SummaryLocation = Effect.Effect.Success<ReturnType<typeof seedSummary>>;

const summarySource = (
  location: SummaryLocation,
  target: QuoteCallSummarySource["target"] = { _tag: "item", topic: 0, item: 1 },
): QuoteCallSummarySource => ({
  kind: "callSummary",
  id: location.callId,
  postId: location.postId,
  teamSlug: location.teamSlug,
  target,
});

const quoteDocument = (quote: JSONContent) => ({
  type: "doc",
  content: [quote, { type: "paragraph", content: [{ type: "text", text: "Worth a look." }] }],
});

interface ValidateLinesOptions {
  readonly source: QuoteCallSummarySource;
  readonly lines: Array.NonEmptyReadonlyArray<string>;
}

const validateLines = ({ source, lines }: ValidateLinesOptions) =>
  runInServerTransaction(
    validateQuotes({
      content: quoteDocument(makeCallSummaryQuoteNode({ source, lines })),
      ctx: BRUNO_CTX,
    }),
  );

const invalidContent = (message: string) =>
  new InvalidArgumentException({ argumentName: "content", message });

const unreadable = invalidContent("Quotes must reference a call summary you can read");
const unmatched = invalidContent("Quoted words must match the call summary");

const accepted = ({ source, lines }: ValidateLinesOptions) => ({
  count: 1,
  callQuotes: [{ source: "summary", callId: source.id }],
  content: quoteDocument(makeCallSummaryQuoteNode({ source, lines })),
});

describe("validateQuotes with call summary quotes", () => {
  it.effect(
    "accepts a whole summary item",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();

        const quote: ValidateLinesOptions = {
          source: summarySource(location),
          lines: ["Northwind is SOC 2 Type II certified."],
        };
        const result = yield* validateLines(quote);

        expect(result).toEqual(accepted(quote));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a selection spanning several items, the next step and the debrief",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();

        const quote: ValidateLinesOptions = {
          source: summarySource(location, { _tag: "item", topic: 0, item: 0 }),
          lines: [
            "Seat price",
            "$18 per seat per month",
            "Send the SOC 2 report.",
            "Share the pilot pricing by Friday.",
            "Northwind is SOC 2 Type II certified.",
          ],
        };
        const result = yield* validateLines(quote);

        expect(result).toEqual(accepted(quote));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a partial line that starts and ends on word boundaries",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();

        const quote: ValidateLinesOptions = {
          source: summarySource(location, { _tag: "overview" }),
          lines: ["pricing and the SOC 2 timeline"],
        };
        const result = yield* validateLines(quote);

        expect(result).toEqual(accepted(quote));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a debrief target when the debrief is current",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();

        const quote: ValidateLinesOptions = {
          source: summarySource(location, { _tag: "debriefCarried", memoryId: "pilotpricing" }),
          lines: ["Share the pilot pricing by Friday"],
        };
        const result = yield* validateLines(quote);

        expect(result).toEqual(accepted(quote));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses tampered words",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();

        const result = yield* validateLines({
          source: summarySource(location),
          lines: ["Northwind is SOC 3 certified."],
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unmatched))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a line that starts or ends inside a word",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();

        const result = yield* validateLines({
          source: summarySource(location),
          lines: ["orthwind is SOC 2"],
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unmatched))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses fragments stitched out of order or from fields that are not consecutive",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();
        const source = summarySource(location, { _tag: "item", topic: 0, item: 0 });

        const reordered = yield* validateLines({
          source,
          lines: ["$18 per seat per month", "Seat price"],
        }).pipe(Effect.exit);
        const skipped = yield* validateLines({
          source,
          lines: ["Seat price", "SOC 2 Type II"],
        }).pipe(Effect.exit);

        expect(Equal.equals(reordered, Exit.fail(unmatched))).toBe(true);
        expect(Equal.equals(skipped, Exit.fail(unmatched))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a target that does not own the first quoted line",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();
        const lines = ["Northwind is SOC 2 Type II certified."] as const;

        const results = yield* Effect.forEach(
          [{ _tag: "overview" }, { _tag: "item", topic: 0, item: 0 }] as const,
          (target) =>
            validateLines({ source: summarySource(location, target), lines }).pipe(Effect.exit),
        );

        expect(Array.every(results, (result) => Equal.equals(result, Exit.fail(unmatched)))).toBe(
          true,
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses an anchor that does not match the quoted lines",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();
        const quote = makeCallSummaryQuoteNode({
          source: summarySource(location),
          lines: ["Northwind is SOC 2 Type II certified."],
        });

        const result = yield* runInServerTransaction(
          validateQuotes({
            content: quoteDocument({
              ...quote,
              attrs: {
                ...quote.attrs,
                anchor: { exact: "Seat price", prefix: "", suffix: "", start: 0 },
              },
            }),
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unmatched))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a quote that carries an image",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();
        const quote = makeCallSummaryQuoteNode({
          source: summarySource(location),
          lines: ["Northwind is SOC 2 Type II certified."],
        });

        const result = yield* runInServerTransaction(
          validateQuotes({
            content: quoteDocument({
              ...quote,
              content: [
                ...(quote.content ?? []),
                { type: "image", attrs: { id: createId(), title: "photo.png", src: null } },
              ],
            }),
            ctx: BRUNO_CTX,
          }),
        ).pipe(Effect.exit);

        expect(
          Equal.equals(result, Exit.fail(invalidContent("Quotes cannot contain files or images"))),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a quote whose conversation or circle is not the call's",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();
        const lines = ["Northwind is SOC 2 Type II certified."] as const;

        const otherConversation = yield* validateLines({
          source: { ...summarySource(location), postId: "not-the-call-conversation" },
          lines,
        }).pipe(Effect.exit);
        const otherCircle = yield* validateLines({
          source: { ...summarySource(location), teamSlug: "not-the-call-circle" },
          lines,
        }).pipe(Effect.exit);

        expect(Equal.equals(otherConversation, Exit.fail(unreadable))).toBe(true);
        expect(Equal.equals(otherCircle, Exit.fail(unreadable))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses targets that are not in the summary or debrief",
    Effect.fn(
      function* () {
        const location = yield* seedSummary();
        const lines = ["Northwind is SOC 2 Type II certified."] as const;

        const results = yield* Effect.forEach(
          [
            { _tag: "item", topic: 0, item: 2 },
            { _tag: "item", topic: 1, item: 0 },
            { _tag: "nextStep", index: 1 },
            { _tag: "debriefAnnotation", index: 0 },
            { _tag: "debriefCarried", memoryId: "somethingelse" },
          ] as const,
          (target) =>
            validateLines({ source: summarySource(location, target), lines }).pipe(Effect.exit),
        );

        expect(Array.every(results, (result) => Equal.equals(result, Exit.fail(unmatched)))).toBe(
          true,
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "ignores a debrief written before the current summary",
    Effect.fn(
      function* () {
        const location = yield* seedSummary({ summaryAt: LATER_SUMMARY_AT });

        const result = yield* validateLines({
          source: summarySource(location, { _tag: "debriefLede" }),
          lines: ["Pricing moved up since the intro call."],
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unmatched))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a call without a summary",
    Effect.fn(
      function* () {
        const location = yield* seedSummary({ summary: null });

        const result = yield* validateLines({
          source: summarySource(location, { _tag: "overview" }),
          lines: ["Northwind walked through pricing"],
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadable))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a call in a circle the member cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
          select: { id: true, teamId: true },
        });
        const location = yield* seedSummary({ postId: post.id, teamId: post.teamId });

        const result = yield* validateLines({
          source: summarySource(location),
          lines: ["Northwind is SOC 2 Type II certified."],
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadable))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] comment with a call summary quote", () => {
  it.effect(
    "captures call_quote_posted from the summary, without turns, once the reply is written",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const location = yield* seedSummary();
        const id = createId();
        const now = Date.now();

        yield* runInServerTransaction(
          commentServerMutators.create.effect({
            args: {
              id,
              postId: location.postId,
              content: quoteDocument(
                makeCallSummaryQuoteNode({
                  source: summarySource(location),
                  lines: ["Northwind is SOC 2 Type II certified."],
                }),
              ),
              createdAt: now,
              eventId: createUlid(now),
              threadSubscriberId: createId(),
              postSubscriberId: createId(),
            },
            ctx: BRUNO_CTX,
          }),
        );

        const posted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "call_quote_posted",
        );

        expect(posted).toHaveLength(1);
        expect(posted[0]?.properties).toMatchObject({
          call_id: location.callId,
          destination: "conversation",
          source: "summary",
          participant_kind: "member",
          $insert_id: `quote-${id}-0`,
        });
        expect(posted[0]?.properties).not.toHaveProperty("turn_count");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
