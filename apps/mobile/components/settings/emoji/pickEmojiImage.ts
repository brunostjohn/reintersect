import type { ImagePickerAsset } from "expo-image-picker";
import { m } from "@reintersect/copy/messages";
import { CUSTOM_EMOJI_MAX_BYTES } from "@reintersect/effect/imageVariants";
import { captureException } from "@sentry/react-native";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { showToast } from "@/lib/toast";

const ACCEPTED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
]);

const PHOTO_TYPE = "image/jpeg";
const PHOTO_MAX_DIMENSION = 512;
const PHOTO_COMPRESSION = 0.9;

const shrinkPhoto = async (asset: ImagePickerAsset): Promise<ImagePickerAsset> => {
  const longest = Math.max(asset.width, asset.height);
  const resize =
    asset.width >= asset.height ? { width: PHOTO_MAX_DIMENSION } : { height: PHOTO_MAX_DIMENSION };
  const result = await manipulateAsync(
    asset.uri,
    longest > PHOTO_MAX_DIMENSION ? [{ resize }] : [],
    { compress: PHOTO_COMPRESSION, format: SaveFormat.JPEG },
  );
  return {
    ...asset,
    fileName: `${(asset.fileName ?? "emoji").replace(/\.[^.]+$/, "")}.jpg`,
    fileSize: undefined,
    height: result.height,
    mimeType: PHOTO_TYPE,
    uri: result.uri,
    width: result.width,
  };
};

const GIF_TYPE = "image/gif";
const PNG_TYPE = "image/png";

const cropToSquare = async (asset: ImagePickerAsset): Promise<ImagePickerAsset> => {
  if (asset.mimeType === GIF_TYPE || asset.width === asset.height) return asset;
  const side = Math.min(asset.width, asset.height);
  const keepsAlpha = asset.mimeType !== PHOTO_TYPE;
  const result = await manipulateAsync(
    asset.uri,
    [
      {
        crop: {
          height: side,
          originX: Math.floor((asset.width - side) / 2),
          originY: Math.floor((asset.height - side) / 2),
          width: side,
        },
      },
    ],
    { compress: 1, format: keepsAlpha ? SaveFormat.PNG : SaveFormat.JPEG },
  );
  return {
    ...asset,
    fileName: `${(asset.fileName ?? "emoji").replace(/\.[^.]+$/, "")}.${keepsAlpha ? "png" : "jpg"}`,
    fileSize: undefined,
    height: result.height,
    mimeType: keepsAlpha ? PNG_TYPE : PHOTO_TYPE,
    uri: result.uri,
    width: result.width,
  };
};

export const pickEmojiImage = async () => {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      quality: 1,
    });
    if (result.canceled) return null;
    const [picked] = result.assets;
    if (!picked) return null;
    if (!ACCEPTED_TYPES.has(picked.mimeType ?? "")) {
      showToast({
        kind: "error",
        title: m.settings_workspace_emoji_upload_issue_unsupported_type(),
      });
      return null;
    }
    const square = await cropToSquare(picked);
    const next = square.mimeType === PHOTO_TYPE ? await shrinkPhoto(square) : square;
    if (next.fileSize !== undefined && next.fileSize > CUSTOM_EMOJI_MAX_BYTES) {
      showToast({ kind: "error", title: m.settings_workspace_emoji_upload_issue_too_large() });
      return null;
    }
    return next;
  } catch (error) {
    captureException(error);
    showToast({ kind: "error", title: m.common_feedback_please_try_again() });
    return null;
  }
};
