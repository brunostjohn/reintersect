import type { Prisma } from "@reintersect/database";
import { CONVERTIBLE_LOCATIONS } from "./fileNodeDocuments";

export const LEGACY_VIDEO_BUCKETS = ["aphrodite", "apollo"] as const;

export const legacyVideoUploadsWhere = (organizationId: string | undefined) =>
  ({
    mimeType: { startsWith: "video/" },
    status: "Uploaded",
    bucket: { in: [...LEGACY_VIDEO_BUCKETS] },
    uploadLocation: { in: [...CONVERTIBLE_LOCATIONS] },
    locationId: { not: null },
    videoAsset: { is: null },
    member: { organizationId },
  }) satisfies Prisma.FileUploadWhereInput;
