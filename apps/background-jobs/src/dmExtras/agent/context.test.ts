import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { pairFromMembers } from "#dmExtras/pair";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { VideoMedia } from "#services/videoMedia";
import { loadDmAgentContext } from "./context.ts";

describe("loadDmAgentContext attachments", () => {
  it.effect.each([true, false])(
    "includes tray uploads in the request, with image input enabled: %s",
    (acceptsImages) => {
      const imageBytes = new Uint8Array([1, 2, 3]);
      const readFile = vi.fn(() => Effect.succeed(imageBytes));

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.memberChatMessage.create({
          data: {
            id: "source-with-tray-image",
            content: { type: "doc", content: [] },
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
        });
        yield* db.fileUpload.create({
          data: {
            id: "dm-request-image",
            fileName: "screenshot.png",
            mimeType: "image/png",
            fileSize: 3,
            memberId: BRUNO_MEMBER_ID,
            memberChatMessageId: "source-with-tray-image",
            uploadLocation: "Message",
            locationId: "source-with-tray-image",
            bucket: "aphrodite",
            objectUrl: "dm-request-image",
            status: "Uploaded",
            width: 800,
            transformStatus: "Completed",
            transformRevision: LADDER_REVISION,
          },
        });

        const context = Option.getOrThrow(
          yield* loadDmAgentContext({
            pair: pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID),
            sourceMessageId: "source-with-tray-image",
            mentionerId: BRUNO_MEMBER_ID,
            agentMessageId: "agent-answer",
            acceptsImages,
            asOf: new Date("2026-10-16T00:00:00Z"),
          }),
        );

        expect(context.request).toBe('<Image assetId="dm-request-image" title="screenshot.png" />');
        expect(context.requestImages).toEqual(
          acceptsImages
            ? [{ assetId: "dm-request-image", image: imageBytes, mediaType: "image/jpeg" }]
            : [],
        );
        expect(readFile).toHaveBeenCalledTimes(acceptsImages ? 1 : 0);
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            createAllDbsLayer({ seed: true }),
            Layer.succeed(AgentMemory, { retrieve: () => Effect.succeed([]) } as never),
            Layer.succeed(CodingEnvironmentVariables, {
              effective: () => Effect.succeed({ sensitiveValues: [] }),
            } as never),
            Layer.succeed(S3Service, { readFile } as never),
            Layer.succeed(VideoMedia, {} as never),
          ),
        ),
      );
    },
    { timeout: 60_000 },
  );
});
