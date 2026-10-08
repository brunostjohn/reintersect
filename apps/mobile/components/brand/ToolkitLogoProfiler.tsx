import type { WebViewMessageEvent } from "react-native-webview";
import { Option, Schema } from "effect";
import { useEffect, useSyncExternalStore } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { API_URL } from "@/lib/constants";

const ToolkitLogoBoundsSchema = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
});

const ToolkitLogoProfileSchema = Schema.Struct({
  kind: Schema.Literal("tile", "mono", "mark"),
  bounds: ToolkitLogoBoundsSchema,
});

const ProfiledLogoSchema = Schema.Struct({
  slug: Schema.String,
  profile: ToolkitLogoProfileSchema,
});

export type ToolkitLogoBounds = typeof ToolkitLogoBoundsSchema.Type;
export type ToolkitLogoProfile = typeof ToolkitLogoProfileSchema.Type;

export const FULL_BOUNDS: ToolkitLogoBounds = { x: 0, y: 0, width: 1, height: 1 };
const NEUTRAL_PROFILE: ToolkitLogoProfile = { kind: "mark", bounds: FULL_BOUNDS };

const decodeProfiledLogo = Schema.decodeUnknownOption(Schema.parseJson(ProfiledLogoSchema));

const profiles = new Map<string, ToolkitLogoProfile>();
const queued = new Set<string>();
const listeners = new Set<() => void>();
const revision = { current: 0 };
const batch: { slugs: ReadonlyArray<string> } = { slugs: [] };

const notify = () => {
  revision.current += 1;
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const settle = (slug: string, profile: ToolkitLogoProfile) => {
  profiles.set(slug, profile);
  queued.delete(slug);
  if (queued.size === 0) batch.slugs = [];
  notify();
};

const enqueue = (slug: string) => {
  queued.add(slug);
  batch.slugs = [...queued].sort();
  notify();
};

export const useToolkitLogoProfile = (slug: string) => {
  useEffect(() => {
    if (!(profiles.has(slug) || queued.has(slug))) enqueue(slug);
  }, [slug]);

  return useSyncExternalStore(subscribe, () => profiles.get(slug));
};

const PROFILER_SCRIPT = `
const PROBE = 64, TILE_COVERAGE = 0.88, ACHROMATIC = 12, MONO_RANGE = 72, INK = 16, OPAQUE = 250;
const FULL = { x: 0, y: 0, width: 1, height: 1 };
const send = (slug, profile) => window.ReactNativeWebView.postMessage(JSON.stringify({ slug, profile }));
const classify = (pixels) => {
  let minX = PROBE, minY = PROBE, maxX = -1, maxY = -1, opaque = 0, chroma = 0, minLuma = 255, maxLuma = 0;
  for (let index = 0; index < PROBE * PROBE; index++) {
    const offset = index * 4, alpha = pixels[offset + 3];
    if (alpha <= INK) continue;
    const x = index % PROBE, y = Math.floor(index / PROBE);
    minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    if (alpha < OPAQUE) continue;
    const red = pixels[offset], green = pixels[offset + 1], blue = pixels[offset + 2];
    const luma = (red + green + blue) / 3;
    opaque++;
    chroma = Math.max(chroma, Math.max(red, green, blue) - Math.min(red, green, blue));
    minLuma = Math.min(minLuma, luma); maxLuma = Math.max(maxLuma, luma);
  }
  if (maxX < 0) return { kind: "mark", bounds: FULL };
  const corners = [0, PROBE - 1, PROBE * (PROBE - 1), PROBE * PROBE - 1].every((index) => pixels[index * 4 + 3] >= OPAQUE);
  if (opaque / (PROBE * PROBE) >= TILE_COVERAGE || corners) return { kind: "tile", bounds: FULL };
  const mono = chroma <= ACHROMATIC && maxLuma - minLuma <= MONO_RANGE;
  return {
    kind: mono ? "mono" : "mark",
    bounds: { x: minX / PROBE, y: minY / PROBE, width: (maxX - minX + 1) / PROBE, height: (maxY - minY + 1) / PROBE },
  };
};
const profile = (slug) => {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.onload = () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = PROBE; canvas.height = PROBE;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      const width = image.naturalWidth || PROBE, height = image.naturalHeight || PROBE;
      const scale = PROBE / Math.max(width, height);
      context.drawImage(image, (PROBE - width * scale) / 2, (PROBE - height * scale) / 2, width * scale, height * scale);
      send(slug, classify(context.getImageData(0, 0, PROBE, PROBE).data));
    } catch (error) {
      send(slug, { kind: "mark", bounds: FULL });
    }
  };
  image.onerror = () => send(slug, { kind: "mark", bounds: FULL });
  image.src = "/toolkit-logo/" + encodeURIComponent(slug) + "?v=2";
};
(window.SLUGS || []).forEach(profile);
`;

const profilerHtml = (slugs: ReadonlyArray<string>) =>
  // i18n-ignore: injected WebView document
  `<!doctype html><html><body><script>window.SLUGS = ${JSON.stringify(slugs)};${PROFILER_SCRIPT}</script></body></html>`;

const onProfilerMessage = (event: WebViewMessageEvent) =>
  Option.match(decodeProfiledLogo(event.nativeEvent.data), {
    onNone: () => undefined,
    onSome: ({ slug, profile }) => settle(slug, profile),
  });

const abandon = () => {
  for (const slug of [...queued]) settle(slug, NEUTRAL_PROFILE);
};

export const ToolkitLogoProfiler = () => {
  useSyncExternalStore(subscribe, () => revision.current);

  if (batch.slugs.length === 0) return null;

  return (
    <View
      pointerEvents="none"
      style={{ height: 1, left: -10, opacity: 0, position: "absolute", top: -10, width: 1 }}
    >
      <WebView
        key={batch.slugs.join(",")}
        source={{ baseUrl: API_URL, html: profilerHtml(batch.slugs) }}
        originWhitelist={["*"]}
        onMessage={onProfilerMessage}
        onError={abandon}
        onContentProcessDidTerminate={abandon}
      />
    </View>
  );
};
