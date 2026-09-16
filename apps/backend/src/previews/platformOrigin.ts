import { PREVIEW_ROOTS } from "@reintersect/effect/previewUrls";
import { Option } from "effect";

const DEPLOYED_ROOTS = Object.values(PREVIEW_ROOTS);

export const isPlatformPreviewOrigin = (value: string | undefined) =>
  Option.liftThrowable((input: string) => new URL(input))(value ?? "").pipe(
    Option.exists(
      ({ hostname }) =>
        DEPLOYED_ROOTS.some((root) => hostname === root || hostname.endsWith(`.${root}`)) ||
        /^\d{4,5}-[^.]+\.previews\.[^.]+\.reintersect\.local$/u.test(hostname),
    ),
  );
