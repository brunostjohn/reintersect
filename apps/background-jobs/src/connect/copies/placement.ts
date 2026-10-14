import type { CopyLocation } from "#connect/copies/types";

export interface UploadPlacementOptions {
  readonly teamId: string;
  readonly location: CopyLocation;
}

export const uploadPlacement = ({ teamId, location }: UploadPlacementOptions) => ({
  ...location,
  teamId,
  commentId: location.uploadLocation === "Comment" ? location.locationId : null,
});
