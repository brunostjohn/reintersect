import type { Prisma } from "@reintersect/database";
import { CONVERTIBLE_LOCATIONS } from "./fileNodeDocuments";

export const legacyVideoUploadsWhere = (organizationId: string | undefined) =>
  ({
    mimeType: { startsWith: "video/" },
    status: "Uploaded",
    bucket: "apollo",
    uploadLocation: { in: [...CONVERTIBLE_LOCATIONS] },
    locationId: { not: null },
    videoAsset: { is: null },
    member: { organizationId },
  }) satisfies Prisma.FileUploadWhereInput;
