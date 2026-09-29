import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Either, Schema } from "effect";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { AssetViewContext } from "#ai/tools/viewAsset";
import {
  CustomEmojiNotFoundError,
  normaliseCustomEmojiReference,
  type ResolvedCustomEmoji,
  resolveCustomEmojiReference,
} from "#emoji/lookupCustomEmoji";

export const LOOKUP_EMOJI_MAX_REFERENCES = 10;

export const LOOKUP_EMOJI_TEXT_ONLY_NOTE =
  "This model cannot view images; the description above is all that is available.";

const LookupEmojiSource = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("workspace") }),
  Schema.Struct({
    kind: Schema.Literal("circle"),
    id: Schema.String,
    name: Schema.NullOr(Schema.String).pipe(
      Schema.annotations({ description: "Circle name, or null when the circle is not visible." }),
    ),
  }),
);

const LookupEmojiResult = Schema.Struct({
  reference: Schema.String.annotations({ description: "The reference this entry answers." }),
  id: Schema.String,
  name: Schema.String,
  aliases: Schema.Array(Schema.String).annotations({
    description: "Other shortcodes for the same emoji; write the canonical name.",
  }),
  description: Schema.NullOr(Schema.String),
  describedBy: Schema.Literal("team", "generated", "none").pipe(
    Schema.annotations({
      description:
        "team: the description was written by the workspace. generated: it is an automatic caption of the image. none: no description exists.",
    }),
  ),
  animated: Schema.Boolean,
  source: LookupEmojiSource,
  removed: Schema.Boolean,
  delivery: Schema.Literal("native", "text").pipe(
    Schema.annotations({
      description:
        "native: the image follows as model content, visible only in the turn that looked it up. text: only the description is available.",
    }),
  ),
  note: Schema.optional(Schema.String),
});

export const LookupEmoji = Tool.make("LookupEmoji", {
  parameters: {
    emojis: Schema.Array(
      Schema.String.annotations({
        description:
          "One emoji reference: a shortcode with or without colons, a custom:<id> reaction key, or a custom emoji id.",
      }),
    )
      .pipe(Schema.minItems(1), Schema.maxItems(LOOKUP_EMOJI_MAX_REFERENCES))
      .annotations({
        description:
          "Up to 10 emoji to look up in one call. Each is a shortcode with or without colons, a custom:<id> reaction key, or a custom emoji id.",
      }),
  },
  description:
    "Look up what custom emoji mean in this workspace, several at once: pass every emoji you need in one call instead of calling it once per emoji. Standard emoji shortcodes such as :tada: are ordinary unicode emoji and need no lookup. Custom emoji are specific to this workspace and their meaning may be defined by the team, so look them up when a :name: shortcode or custom:<id> reaction matters to the answer and its meaning is unclear. Returns a description per emoji and, when this model can view images, each image itself, visible only in the turn that looked it up. References that match nothing are listed in notFound.",
  dependencies: [CurrentUser, PrismaService, AssetViewContext, AgentConversationContext],
  success: Schema.Struct({
    results: Schema.Array(LookupEmojiResult),
    notFound: Schema.Array(Schema.String).annotations({
      description: "References that match no custom emoji in this workspace.",
    }),
  }),
  failure: Schema.Union(CustomEmojiNotFoundError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "Look up emoji")
  .annotate(InvocationStatus, {
    invoking: "Looking up emoji",
    invoked: "Looked up emoji",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const LookupEmojiLive = Effect.fn("ai.LookupEmojiLive")(function* ({
  emojis,
}: Tool.Parameters<typeof LookupEmoji>): EffectToolFn<typeof LookupEmoji> {
  const user = yield* CurrentUser;
  const { inputModalities } = yield* AssetViewContext;
  const { emojiCircleIds } = yield* AgentConversationContext;

  const delivery = inputModalities.includes("image")
    ? { delivery: "native" as const }
    : { delivery: "text" as const, note: LOOKUP_EMOJI_TEXT_ONLY_NOTE };
  const inScope = (emoji: ResolvedCustomEmoji) =>
    emoji.source.kind === "workspace" ||
    emojiCircleIds === undefined ||
    Array.contains(emojiCircleIds, emoji.source.id);
  const [missing, resolved] = yield* Effect.forEach(
    Array.dedupe(emojis),
    (reference) =>
      resolveCustomEmojiReference({
        orgId: user.orgId,
        reference,
        subject: { memberId: user.memberId, orgId: user.orgId, userId: user.userId },
      }).pipe(
        Effect.filterOrFail(
          inScope,
          () =>
            new CustomEmojiNotFoundError({
              reference: normaliseCustomEmojiReference(reference).value,
            }),
        ),
        Effect.map((emoji) => Either.right({ reference, emoji })),
        Effect.catchTags({
          CustomEmojiNotFoundError: (error) => Effect.succeed(Either.left({ reference, error })),
          PrismaConnectionError: (error) => withSafeToolFailure(Effect.fail(error)),
        }),
      ),
    { concurrency: "unbounded" },
  ).pipe(Effect.map(Array.separate));

  if (Array.isEmptyReadonlyArray(resolved) && Array.isNonEmptyReadonlyArray(missing)) {
    return yield* Array.headNonEmpty(missing).error;
  }

  yield* Effect.annotateCurrentSpan({
    "emoji.requested": emojis.length,
    "emoji.resolved": resolved.length,
    "emoji.not_found": missing.length,
    "emoji.delivery": delivery.delivery,
  });

  return {
    results: Array.map(resolved, ({ reference, emoji }) => ({
      reference,
      id: emoji.id,
      name: emoji.name,
      aliases: emoji.aliases,
      description: emoji.meaning,
      describedBy: emoji.describedBy,
      animated: emoji.animated,
      source: emoji.source,
      removed: emoji.removed,
      ...delivery,
    })),
    notFound: Array.map(missing, ({ reference }) => reference),
  };
});
