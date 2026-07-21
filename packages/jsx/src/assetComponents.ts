import type { FileProps, ImageProps, ReintersectAssetSource } from "./types";
import { node } from "./component";

/**
 * Embeds a new image source or references an existing uploaded image.
 *
 * ![An image rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-image.png)
 *
 * @remarks New images require `source`, `name`, and `type`. Existing images use only `assetId`.
 * Source-backed images are uploaded automatically by SDK reply operations.
 */
export const Image = <Source extends ReintersectAssetSource = ReintersectAssetSource>(
  props: ImageProps<Source>,
) => node("image", props);

/**
 * Attaches a new file source or references an existing uploaded file.
 *
 * ![A file attachment rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-file.png)
 *
 * @remarks New files require `source`, `name`, and `type`. Existing files use only `assetId`.
 * Source-backed files are uploaded automatically by SDK reply operations.
 */
export const File = <Source extends ReintersectAssetSource = ReintersectAssetSource>(
  props: FileProps<Source>,
) => node("file", props);
