export const MAX_IMAGE_WIDTH = 600;
export const MAX_IMAGE_HEIGHT = 400;
export const MIN_IMAGE_HEIGHT = 120;
export const MIN_IMAGE_WIDTH = 120;
export const IMAGE_ACTIONS_MERGE_WIDTH = 180;

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface PreferredImageDimensions {
  aspectRatio: number;
  preferredWidth: number;
  preferredHeight: number;
  shouldMergeActions: boolean;
}

export const getPreferredImageDimensions = ({
  width,
  height,
}: ImageDimensions): PreferredImageDimensions => {
  const aspectRatio = width / height;
  const preferredWidth = Math.min(MAX_IMAGE_WIDTH, MAX_IMAGE_HEIGHT * aspectRatio);

  return {
    aspectRatio,
    preferredWidth,
    preferredHeight: preferredWidth / aspectRatio,
    shouldMergeActions: preferredWidth <= IMAGE_ACTIONS_MERGE_WIDTH,
  };
};
