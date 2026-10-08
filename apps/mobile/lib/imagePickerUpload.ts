import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { showToast } from "@/lib/toast";

const MAX_DIMENSION = 1024;

export interface CreateImagePickerUploadOptions {
  upload: (payload: FormData) => Promise<unknown>;
  filename: string;
  errorTitle: string;
  field?: string;
  aspect?: [number, number];
  maxDimension?: number;
}

export const createImagePickerUpload =
  ({
    upload,
    filename,
    errorTitle,
    field = "image",
    aspect = [1, 1],
    maxDimension = MAX_DIMENSION,
  }: CreateImagePickerUploadOptions) =>
  async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        aspect,
        exif: false,
        mediaTypes: ["images"],
        quality: 1,
      });
      if (result.canceled) return;
      const [asset] = result.assets;
      if (!asset) return;

      const resized = await manipulateAsync(
        asset.uri,
        asset.width > maxDimension ? [{ resize: { width: maxDimension } }] : [],
        { compress: 0.9, format: SaveFormat.JPEG },
      );

      const payload = new FormData();
      payload.append(field, {
        name: filename,
        type: "image/jpeg",
        uri: resized.uri,
      } as unknown as Blob);

      await upload(payload);
    } catch (error) {
      captureException(error);
      showToast({ detail: m.common_feedback_please_try_again(), kind: "error", title: errorTitle });
    }
  };
