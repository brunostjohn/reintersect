import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { Tool } from "@effect/ai";
import type { ModelImage } from "#assets/modelImages";
import type { ReadMyDirectMessages } from "./tool.ts";
import type { DmReachTurnFacts } from "./types.ts";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect } from "effect";
import { imageTagAssetIds } from "#ai/imageTags";
import { nativeFilesContent } from "#ai/nativeFileOutput";
import { TOOL_PAGE_IMAGE_LIMIT } from "#ai/nativeImagesModelOutput";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { loadModelImages } from "#assets/modelImages";

type ReadMyDirectMessagesOutput = Tool.SuccessEncoded<typeof ReadMyDirectMessages>;

interface DmReachImagesModelOutputOptions {
  readonly facts: DmReachTurnFacts;
  readonly output: ReadMyDirectMessagesOutput;
}

interface ConversationImagesOptions {
  readonly facts: DmReachTurnFacts;
  readonly conversation: ReadMyDirectMessagesOutput["conversations"][number];
  readonly limit: number;
}

const conversationImages = ({ facts, conversation, limit }: ConversationImagesOptions) =>
  loadModelImages({ assetIds: Array.reverse(imageTagAssetIds(conversation.text)), limit }).pipe(
    Effect.provideService(
      ToolAudience,
      Audience.Pair({
        memberIds: [facts.asker.memberId, conversation.withMemberId],
        allowedCircleIds: facts.audience.allowedCircleIds,
        sourceMessageId: conversation.latestMessageId,
      }),
    ),
    Effect.provideService(CurrentUser, facts.asker),
  );

export const dmReachImagesModelOutput = Effect.fn("circleAgent.dmReach.imagesModelOutput")(
  function* ({ facts, output }: DmReachImagesModelOutputOptions) {
    const json = { type: "json" as const, value: output } satisfies ToolResultOutput;

    if (!Array.contains(facts.inputModalities, "image")) return json;

    const images = yield* Effect.reduce(
      output.conversations,
      Array.empty<ModelImage>(),
      (loaded, conversation) =>
        Effect.if(loaded.length >= TOOL_PAGE_IMAGE_LIMIT, {
          onTrue: () => Effect.succeed(loaded),
          onFalse: () =>
            conversationImages({
              facts,
              conversation,
              limit: TOOL_PAGE_IMAGE_LIMIT - loaded.length,
            }).pipe(Effect.map((found) => Array.appendAll(loaded, found))),
        }),
    );

    if (Array.isEmptyReadonlyArray(images)) return json;

    return nativeFilesContent({
      json: { ...output, attachedImages: Array.map(images, ({ assetId }) => assetId) },
      files: Array.map(images, ({ bytes, fileName, mediaType }) => ({
        mediaType,
        filename: fileName,
        data: bytes,
      })),
    });
  },
);
