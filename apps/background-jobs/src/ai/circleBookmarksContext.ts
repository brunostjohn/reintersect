import type { AgentConversationPurpose } from "@reintersect/effect/schema";
import type { Context } from "effect";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { circleBookmarksSection } from "#ai/prompts/index";
import { loadAccessibleCircleBookmarks, loadExecuteCircleId } from "#services/circleBookmarks";

type TurnUser = Context.Tag.Service<typeof CurrentUser>;

interface CircleBookmarksContextOptions {
  readonly initiatedFromPostId: string | null | undefined;
  readonly purpose: AgentConversationPurpose;
  readonly user: TurnUser;
}

export const loadCircleBookmarksContext = Effect.fn("ai.circleBookmarksContext")(
  function* ({ initiatedFromPostId, purpose }: CircleBookmarksContextOptions) {
    const originPost = Option.fromNullable(purpose === "execute" ? initiatedFromPostId : null);

    if (Option.isNone(originPost)) return "";

    const teamId = yield* loadExecuteCircleId(originPost.value);

    if (Option.isNone(teamId)) return "";

    const loaded = yield* loadAccessibleCircleBookmarks(teamId.value);
    const section = Option.match(loaded, {
      onNone: () => "",
      onSome: ({ circle: { name }, bookmarks }) =>
        circleBookmarksSection({ circleName: name, bookmarks }),
    });

    return section === "" ? "" : `\n\n${section}`;
  },
  (effect, { user }) =>
    effect.pipe(
      Effect.provideService(CurrentUser, user),
      Effect.catchAll((cause) =>
        Effect.logWarning("Left the circle bookmarks out after a failed lookup", cause).pipe(
          Effect.as(""),
        ),
      ),
    ),
);
