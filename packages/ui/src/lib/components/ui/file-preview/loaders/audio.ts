import { Array, Effect } from "effect";
import {
  FilePreviewDecodeError,
  FilePreviewLibraryLoadError,
} from "#lib/components/ui/file-preview/errors.js";

const WAVEFORM_SAMPLE_RATE = 8000;

export interface AudioWaveform {
  peaks: Float32Array[];
  duration: number;
}

export interface MountWaveformOptions {
  container: HTMLElement;
  media: HTMLMediaElement;
  waveform: AudioWaveform;
  onready: () => void;
  onfailure: () => void;
}

const importWaveSurfer = Effect.tryPromise({
  try: () => import("wavesurfer.js"),
  catch: () => new FilePreviewLibraryLoadError({ library: "wavesurfer.js" }),
});

const decodingContext = Effect.acquireRelease(
  Effect.try({
    try: () => new AudioContext({ sampleRate: WAVEFORM_SAMPLE_RATE }),
    catch: () => new FilePreviewDecodeError(),
  }),
  (context) => Effect.promise(() => context.close()).pipe(Effect.ignore),
);

export const decodeWaveform = Effect.fn("filePreview.decodeWaveform")(function* (
  bytes: Uint8Array,
) {
  const context = yield* decodingContext;

  const buffer = yield* Effect.tryPromise({
    try: () => context.decodeAudioData(bytes.slice().buffer),
    catch: () => new FilePreviewDecodeError(),
  });

  return {
    peaks: Array.makeBy(buffer.numberOfChannels, (channel) => buffer.getChannelData(channel)),
    duration: buffer.duration,
  } satisfies AudioWaveform;
}, Effect.scoped);

const themeColor = (element: HTMLElement, token: string, alpha: number) =>
  `hsl(${getComputedStyle(element).getPropertyValue(token).trim()} / ${alpha})`;

export const mountWaveform = (options: MountWaveformOptions) =>
  Effect.acquireRelease(
    importWaveSurfer.pipe(
      Effect.map(({ default: WaveSurfer }) => {
        const surfer = WaveSurfer.create({
          container: options.container,
          media: options.media,
          peaks: options.waveform.peaks,
          duration: options.waveform.duration,
          height: 48,
          normalize: true,
          waveColor: themeColor(options.container, "--muted-foreground", 0.45),
          progressColor: themeColor(options.container, "--primary", 1),
          cursorColor: themeColor(options.container, "--primary", 1),
          cursorWidth: 1,
          barWidth: 2,
          barGap: 1,
          barRadius: 2,
        });
        surfer.on("ready", options.onready);
        surfer.on("error", options.onfailure);
        return surfer;
      }),
    ),
    (surfer) => Effect.sync(() => surfer.destroy()),
  );
