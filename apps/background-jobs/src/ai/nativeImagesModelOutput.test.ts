import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { imageTagAssetIds } from "#ai/imageTags";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { readCircleChatImageIds } from "#ai/tools/circleChat/readCircleChat";
import { readConversationImageIds } from "#ai/tools/readConversation";
import { readDirectMessagesImageIds } from "#dmExtras/agent/readMessages";
import { nativeImagesModelOutput, TOOL_PAGE_IMAGE_LIMIT } from "./nativeImagesModelOutput";

const upload = (id: string, mimeType = "image/png") => ({
  id,
  fileName: `${id}.png`,
  memberId: "member-1",
  mimeType,
  fileSize: 3,
  width: 800,
  transformStatus: "Completed",
  transformRevision: LADDER_REVISION,
  bucket: "aphrodite",
  objectUrl: id,
  uploadLocation: "Message",
  locationId: "message-1",
  agentConversationId: null,
  agentConversationAttachment: null,
  member: { organizationId: "org-1" },
  videoAsset: null,
});

const fixture = (uploads: ReadonlyArray<ReturnType<typeof upload>>) => {
  const findUnique = vi.fn(({ where }: { readonly where: { readonly id: string } }) =>
    Effect.succeed(Option.getOrNull(Array.findFirst(uploads, ({ id }) => id === where.id))),
  );
  const readFile = vi.fn(() => Effect.succeed(new Uint8Array([7, 8, 9])));
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      fileUpload: { findUnique },
      memberChatMessage: { findFirst: () => Effect.succeed({ id: "message-1" }) },
    } as never),
    Layer.succeed(S3Service, { readFile } as never),
  );

  return { findUnique, readFile, layer };
};

const withToolContext = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.provideService(
      ToolAudience,
      Audience.Pair({
        memberIds: ["member-1", "member-2"],
        allowedCircleIds: [],
        sourceMessageId: "message-1",
      }),
    ),
    Effect.provideService(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
  );

const OUTPUT = { text: "Two photos", note: "Quoted for context." };

describe("nativeImagesModelOutput", () => {
  it.effect("keeps the plain output when the model takes no images", () => {
    const { findUnique, layer } = fixture([upload("a1")]);

    return Effect.gen(function* () {
      const result = yield* nativeImagesModelOutput({
        output: OUTPUT,
        assetIds: ["a1"],
        inputModalities: ["text"],
      }).pipe(withToolContext);

      expect(result).toEqual({ type: "json", value: OUTPUT });
      expect(findUnique).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("attaches up to four distinct raster images in the order picked", () => {
    const ids = ["a1", "a2", "a3", "a4", "a5"];
    const { layer } = fixture([
      upload("vector", "image/svg+xml"),
      ...Array.map(ids, (id) => upload(id)),
    ]);

    return Effect.gen(function* () {
      const result = yield* nativeImagesModelOutput({
        output: OUTPUT,
        assetIds: ["a1", "vector", "a1", "a2", "hidden", "a3", "a4", "a5"],
        inputModalities: ["text", "image"],
      }).pipe(withToolContext);

      expect(TOOL_PAGE_IMAGE_LIMIT).toBe(4);
      expect(result).toEqual({
        type: "content",
        value: [
          {
            type: "text",
            text: JSON.stringify({ ...OUTPUT, attachedImages: ["a1", "a2", "a3", "a4"] }),
          },
          ...Array.map(["a1", "a2", "a3", "a4"], (id) => ({
            type: "file",
            mediaType: "image/jpeg",
            filename: `${id}.png`,
            data: { type: "data", data: new Uint8Array([7, 8, 9]) },
          })),
        ],
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps the plain output when no picked image can be seen", () => {
    const { readFile, layer } = fixture([]);

    return Effect.gen(function* () {
      const result = yield* nativeImagesModelOutput({
        output: OUTPUT,
        assetIds: ["hidden"],
        inputModalities: ["image"],
      }).pipe(withToolContext);

      expect(result).toEqual({ type: "json", value: OUTPUT });
      expect(readFile).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});

describe("imageTagAssetIds", () => {
  it("reads asset ids from image tags and ignores other tags", () => {
    expect(
      imageTagAssetIds(
        [
          'Look <Image assetId="a1" title="one.png" />',
          '<Video assetId="v1" />',
          '<FileDownload attachmentId="f1" label="spec.pdf" />',
          '<Image title="two &quot;b&quot;.png" assetId="a2" />',
        ].join("\n"),
      ),
    ).toEqual(["a1", "a2"]);
  });
});

describe("read tool image pickers", () => {
  it("picks circle chat images newest first from tags and image attachments", () => {
    const message = (id: string, text: string, attachments: ReadonlyArray<object> = []) => ({
      kind: "message" as const,
      id,
      author: "Ada",
      sentAt: "2026-10-01T09:00:00.000Z",
      text,
      conversation: null,
      attachments: attachments as never,
      link: `https://app.test/${id}`,
    });

    expect(
      readCircleChatImageIds({
        circle: { id: "circle-1", name: "Frens", slug: "frens", url: "https://app.test/frens" },
        entries: [
          message("m1", '<Image assetId="old" />', [
            { assetId: "old-gif", name: "dance.gif", kind: "gif" },
          ]),
          {
            kind: "call",
            id: "call-1",
            at: "2026-10-01T09:30:00.000Z",
            status: "ended",
            link: "https://app.test/call-1",
          },
          message("m2", "New photos", [
            { assetId: "new", name: "new.png", kind: "image" },
            { assetId: "spec", name: "spec.pdf", kind: "doc" },
          ]),
        ],
      }),
    ).toEqual(["new", "old", "old-gif"]);
  });

  it("picks conversation images newest first with the opening post last", () => {
    const attachment = (assetId: string, mediaCategory: string) =>
      ({ assetId, fileName: `${assetId}.png`, mediaCategory, fileSize: 3 }) as never;
    const reply = (id: string, content: string, attachments: ReadonlyArray<never>) =>
      ({ id, content, attachments }) as never;

    expect(
      readConversationImageIds({
        content: '<Image assetId="post-inline" />',
        attachments: [attachment("post-tray", "image")],
        messages: [
          reply("r1", "First", [attachment("first", "image"), attachment("sheet", "spreadsheet")]),
          reply("r2", '<Image assetId="second" />', []),
        ],
      } as never),
    ).toEqual(["second", "first", "post-inline", "post-tray"]);
  });

  it("picks direct message images newest first", () => {
    expect(
      readDirectMessagesImageIds({
        text: '### Ada\n<Image assetId="older" />\n\n---\n\n### Bo\n<Image assetId="newer" />',
      }),
    ).toEqual(["newer", "older"]);
  });
});
