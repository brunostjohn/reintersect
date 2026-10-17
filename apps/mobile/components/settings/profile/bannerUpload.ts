import { bannerAccentFromPixels, NEUTRAL_BANNER_ACCENT } from "@reintersect/effect/schema";
import { Array, Effect, Option, Schema } from "effect";
import { Image } from "expo-image";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { APIClient } from "@/lib/effect/api";
import { BANNER_MAX_OUTPUT, bannerCrop } from "./bannerCrop";
import { blurhashPixels } from "./blurhashPixels";

const BANNER_PICKER_ASPECT: [number, number] = [5, 2];
const BANNER_QUALITY = 0.9;
const BLURHASH_COMPONENTS: [number, number] = [6, 3];
const SAMPLE_WIDTH = 40;
const SAMPLE_HEIGHT = 16;

export class BannerPickError extends Schema.TaggedError<BannerPickError>()("BannerPickError", {
  cause: Schema.Defect,
}) {}

const cropBanner = ({ uri, width, height }: ImagePicker.ImagePickerAsset) => {
  const crop = bannerCrop({ width, height });
  const resize = crop.width > BANNER_MAX_OUTPUT ? [{ resize: { width: BANNER_MAX_OUTPUT } }] : [];

  return Effect.tryPromise({
    try: () =>
      manipulateAsync(uri, [{ crop }, ...resize], {
        compress: BANNER_QUALITY,
        format: SaveFormat.JPEG,
      }),
    catch: (cause) => new BannerPickError({ cause }),
  }).pipe(Effect.map((result) => result.uri));
};

export const pickBannerImage = Effect.tryPromise({
  try: () =>
    ImagePicker.launchImageLibraryAsync({
      allowsEditing: Platform.OS === "android",
      aspect: BANNER_PICKER_ASPECT,
      exif: false,
      mediaTypes: ["images"],
      quality: 1,
    }),
  catch: (cause) => new BannerPickError({ cause }),
}).pipe(
  Effect.flatMap((result) =>
    Option.match(result.canceled ? Option.none() : Array.head(result.assets), {
      onNone: () => Effect.succeedNone,
      onSome: (asset) => cropBanner(asset).pipe(Effect.map(Option.some)),
    }),
  ),
  Effect.withSpan("profile.pickBannerImage"),
);

export const sampleBannerAccent = (uri: string) =>
  Effect.tryPromise(() => Image.generateBlurhashAsync(uri, BLURHASH_COMPONENTS)).pipe(
    Effect.flatMap(Effect.fromNullable),
    Effect.map((hash) =>
      bannerAccentFromPixels(blurhashPixels({ hash, width: SAMPLE_WIDTH, height: SAMPLE_HEIGHT })),
    ),
    Effect.orElseSucceed(() => NEUTRAL_BANNER_ACCENT),
    Effect.withSpan("profile.sampleBannerAccent"),
  );

export const uploadMemberBanner = Effect.fn("profile.uploadMemberBanner")(function* (uri: string) {
  const client = yield* APIClient;
  const accent = yield* sampleBannerAccent(uri);
  const payload = new FormData();

  payload.append("banner", { name: "banner.jpg", type: "image/jpeg", uri } as unknown as Blob);
  payload.append("accent", accent);

  return yield* client.Members.updateMemberBanner({ payload });
});
