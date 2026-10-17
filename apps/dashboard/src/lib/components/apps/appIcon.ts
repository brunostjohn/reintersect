import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { wrapApollo } from "$lib/utils";

interface AppIconSourcesOptions {
  readonly iconAssetId?: string | null;
  readonly iconTransformedAt?: number | null;
}

export const appIconSources = ({ iconAssetId, iconTransformedAt }: AppIconSourcesOptions) => ({
  iconUrl: wrapApollo(iconAssetId),
  iconSrcset: buildAvatarSrcset({ image: iconAssetId, imageTransformedAt: iconTransformedAt }),
});
