import { Toolkit } from "@effect/ai";
import { Effect, Schema } from "effect";
import { MemoryScopeName } from "#ai/tools/memoryLib";
import { Remember, RememberLive } from "#ai/tools/remember";
import { SearchMemories, SearchMemoriesLive } from "#ai/tools/searchMemories";
import { SearchReintersect, SearchReintersectLive } from "#ai/tools/searchReintersect";
import { ReintersectSearchKind } from "#services/reintersectSearch/index";

const PAIR_SCOPE_NOTE = "pair is the memory the two people in this direct conversation share.";

export const DirectSearchReintersect = SearchReintersect.setParameters({
  ...SearchReintersect.parametersSchema.fields,
  kinds: Schema.Array(
    ReintersectSearchKind.pipe(
      Schema.annotations({
        description:
          "One result kind to include: appObject, call, circle, conversation, decision, directMessage, file, importedMessage, person, or reply.",
      }),
    ),
  ).pipe(
    Schema.maxItems(10),
    Schema.annotations({
      description:
        "Optional result kinds. Omit to search this direct conversation together with conversations, replies, decisions, files, calls, circles, people, imported Slack and Discord messages, and objects from installed apps. directMessage results come only from this direct conversation; read the messages around one with ReadDirectMessages before you answer from it.",
    }),
    Schema.optional,
  ),
});

export const DirectSearchMemories = SearchMemories.setParameters({
  ...SearchMemories.parametersSchema.fields,
  scope: Schema.optional(
    MemoryScopeName.pipe(
      Schema.annotations({
        description: `Narrow the search to one memory. Omit to search everything you can see here. ${PAIR_SCOPE_NOTE}`,
      }),
    ),
  ),
});

export const DirectRemember = Remember.setParameters({
  ...Remember.parametersSchema.fields,
  scope: MemoryScopeName.pipe(
    Schema.annotations({
      description: `Which memory the fact belongs to. ${PAIR_SCOPE_NOTE}`,
    }),
  ),
});

export const DirectScopedToolkit = Toolkit.make(
  DirectSearchReintersect,
  DirectSearchMemories,
  DirectRemember,
);

export const DirectScopedToolkitLive = DirectScopedToolkit.toLayer(
  Effect.succeed({
    SearchReintersect: SearchReintersectLive,
    SearchMemories: SearchMemoriesLive,
    Remember: RememberLive,
  } satisfies Toolkit.HandlersFrom<(typeof DirectScopedToolkit)["tools"]>),
);
