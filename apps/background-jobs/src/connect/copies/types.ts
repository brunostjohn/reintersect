import type {
  Prisma,
  TeamConnectionPeer,
  UploadLocation,
} from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { HashMap, HashSet } from "effect";

export type MirrorUploadLocation = Extract<
  UploadLocation,
  "Post" | "Comment" | "IntegrationBlock" | "IntegrationBlockMirror"
>;

export interface CopySet {
  readonly targets: HashMap.HashMap<string, string>;
  readonly owned: HashSet.HashSet<string>;
}

export interface PeerCopies extends CopySet {
  readonly blocks: HashMap.HashMap<string, CopySet>;
}

export const NO_COPY_SET: CopySet = { targets: HashMap.empty(), owned: HashSet.empty() };

export const NO_COPIES: PeerCopies = { ...NO_COPY_SET, blocks: HashMap.empty() };

export interface CopyLocation {
  readonly uploadLocation: MirrorUploadLocation;
  readonly locationId: string;
}

export interface CopyLocations {
  readonly uploadLocation: MirrorUploadLocation;
  readonly locationIds: ReadonlyArray<string>;
}

export interface StageCopiesOptions {
  readonly targetPeer: TeamConnectionPeer;
  readonly sourceOrgId: string | null;
  readonly createdByMemberId: string | null;
  readonly source: CopyLocation;
  readonly documents: ReadonlyArray<JSONContent>;
}

export const ORIGIN_UPLOAD_SELECT = {
  id: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
  bucket: true,
  objectUrl: true,
  width: true,
  height: true,
  blurhash: true,
  pageCount: true,
  imageAnimated: true,
  videoAsset: {
    select: {
      status: true,
      playbackId: true,
      errorMessage: true,
      durationMs: true,
      aspectRatio: true,
      resolutionTier: true,
      transcriptStatus: true,
      transcriptTrackId: true,
      staticRenditionStatus: true,
      cues: {
        orderBy: { seq: "asc" },
        select: { seq: true, startMs: true, endMs: true, text: true },
      },
    },
  },
} satisfies Prisma.FileUploadSelect;

export type OriginUpload = Prisma.FileUploadGetPayload<{ select: typeof ORIGIN_UPLOAD_SELECT }>;

export type OriginVideo = NonNullable<OriginUpload["videoAsset"]>;

export interface CreateCopyOptions {
  readonly origin: OriginUpload;
  readonly copyId: string;
  readonly orgId: string;
  readonly memberId: string;
}

export interface StageCopyOptions {
  readonly origin: OriginUpload;
  readonly targetPeerId: string;
  readonly orgId: string;
  readonly memberId: string;
}
