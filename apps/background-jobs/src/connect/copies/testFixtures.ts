import type { VideoAssetStatus } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type { CopyLocation } from "#connect/copies/types";
import { PrismaService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { HOST_TEAM_ID, inTransaction, minutesAgo } from "#connect/reintersect/testFixtures";

export const ORIGIN_PLAYBACK_ID = "playback-origin";

export const ORIGIN_ASSET_ID = "asset-origin";

export const VIDEO_ATTRS = {
  title: "walkthrough.mp4",
  size: 2048,
  type: "video/mp4",
  durationMs: 42_000,
  aspectRatio: "16:9",
};

export const imageNode = (id: string, alt: string): JSONContent => ({
  type: "image",
  attrs: { id, src: id, title: null, alt, width: 800, height: 600 },
});

export const fileNode = (id: string, title: string): JSONContent => ({
  type: "file",
  attrs: { id, title, type: "application/pdf", size: 1024 },
});

export const videoNode = (id: string): JSONContent => ({
  type: "video",
  attrs: { id, ...VIDEO_ATTRS },
});

export const momentNode = (assetId: string, label: string): JSONContent => ({
  type: "videoMoment",
  attrs: { assetId, timeMs: 12_000, label },
});

const ORIGIN_FILES = {
  image: { fileName: "diagram.png", mimeType: "image/png" },
  file: { fileName: "plan.pdf", mimeType: "application/pdf" },
  video: { fileName: "walkthrough.mp4", mimeType: "video/mp4" },
} as const;

export interface CreateOriginUploadOptions {
  readonly id: string;
  readonly kind: keyof typeof ORIGIN_FILES;
  readonly location: CopyLocation;
  readonly videoStatus?: VideoAssetStatus;
  readonly orgId?: string;
  readonly memberId?: string;
  readonly muxAssetId?: string | null;
}

export const createOriginUpload = ({
  id,
  kind,
  location,
  videoStatus = "Ready",
  orgId = REINTERSECT_ORG_ID,
  memberId = BRUNO_MEMBER_ID,
  muxAssetId = ORIGIN_ASSET_ID,
}: CreateOriginUploadOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const video = kind === "video";

    yield* db.fileUpload.create({
      data: {
        id,
        ...ORIGIN_FILES[kind],
        fileSize: 1024,
        memberId,
        bucket: video ? "mux" : "aphrodite",
        objectUrl: video ? "mux-upload-origin" : `${orgId}/files/${id}`,
        status: "Uploaded",
        width: 800,
        height: 600,
        ...location,
      },
    });
    yield* db.videoAsset
      .create({
        data: {
          fileUploadId: id,
          orgId,
          muxAssetId,
          muxUploadId: muxAssetId === null ? null : "mux-upload-origin",
          playbackId: ORIGIN_PLAYBACK_ID,
          status: videoStatus,
          durationMs: VIDEO_ATTRS.durationMs,
          aspectRatio: VIDEO_ATTRS.aspectRatio,
          transcriptStatus: "Ready",
          transcriptTrackId: "track-origin",
          staticRenditionStatus: "Ready",
          cues: {
            create: [
              { seq: 0, startMs: 0, endMs: 4000, text: "Welcome to the walkthrough." },
              { seq: 1, startMs: 4000, endMs: 9000, text: "Here is the plan." },
            ],
          },
        },
      })
      .pipe(Effect.when(() => video));
  });

export const createSourceConversation = (content: JSONContent) =>
  Effect.gen(function* () {
    const writer = yield* CircleTimelineWriter;

    return yield* inTransaction((tx) =>
      writer.createConversation({
        tx,
        teamId: HOST_TEAM_ID,
        authorActorId: BRUNO_MEMBER_ID,
        title: textDocument("Launch plan"),
        content,
        createdAt: minutesAgo(30),
      }),
    );
  });
