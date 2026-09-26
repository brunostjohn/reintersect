import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { getCirclePermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { loadAccessibleCircleBookmarks } from "#services/circleBookmarks";

const CIRCLE_UNAVAILABLE_MESSAGE = "That circle is not available to you.";

export const ListCircleBookmarks = Tool.make("ListCircleBookmarks", {
  description:
    "List the bookmarks a circle keeps pinned in its sidebar: links the team chose to keep close, grouped by folder, with the exact URLs. Use it when a task needs that circle's own docs, trackers, dashboards or repositories, before searching the web or guessing which connected app holds them. Take the circle id from GetCircles or from the conversation.",
  parameters: {
    circleId: Schema.String.annotations({
      description: "Id of the circle, from GetCircles or the conversation.",
    }),
  },
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    circle: Schema.Struct({
      id: Schema.String.annotations({ description: "The circle id." }),
      name: Schema.String.annotations({ description: "The circle name." }),
      slug: Schema.String.annotations({ description: "The circle slug." }),
      url: Schema.String.annotations({ description: "Link to the circle in Reintersect." }),
    }).annotations({ description: "The circle the bookmarks belong to." }),
    bookmarks: Schema.Array(
      Schema.Struct({
        id: Schema.String.annotations({ description: "The bookmark id." }),
        name: Schema.String.annotations({ description: "The label the team gave the link." }),
        href: Schema.String.annotations({ description: "The exact URL the bookmark opens." }),
        folder: Schema.NullOr(Schema.String).annotations({
          description: "Name of the folder holding the link; null when it sits at the top level.",
        }),
      }).annotations({ description: "One pinned link." }),
    ).annotations({ description: "Pinned links in sidebar order, each with its folder." }),
  }),
  failure: ToolExecutionFailedError,
})
  .annotate(Tool.Title, "List Circle Bookmarks")
  .annotate(InvocationStatus, {
    invoking: "Loading circle bookmarks",
    invoked: "Loaded circle bookmarks",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const ListCircleBookmarksLive = Effect.fn("ai.ListCircleBookmarksLive")(function* ({
  circleId,
}: Tool.Parameters<typeof ListCircleBookmarks>): EffectToolFn<typeof ListCircleBookmarks> {
  const loaded = yield* withSafeToolFailure(loadAccessibleCircleBookmarks(circleId));

  const { circle, bookmarks } = yield* Option.match(loaded, {
    onNone: () =>
      Effect.fail(
        new ToolExecutionFailedError({
          guidance: CIRCLE_UNAVAILABLE_MESSAGE,
          message: CIRCLE_UNAVAILABLE_MESSAGE,
        }),
      ),
    onSome: Effect.succeed,
  });

  yield* Effect.annotateCurrentSpan({ "circleBookmarks.count": bookmarks.length });

  return {
    circle: {
      ...circle,
      url: getCirclePermalink({ origin: appUrl, teamSlug: circle.slug }),
    },
    bookmarks,
  };
});
