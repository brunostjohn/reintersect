import type { VideoProbe } from "./types.ts";

const PROBE_TIMEOUT_MS = 3000;
const POSTER_MAX_WIDTH = 640;
const POSTER_SEEK_SECONDS = 0.1;
const POSTER_JPEG_QUALITY = 0.8;
const RATIO_TERM_MAX = 9999;

const EMPTY_PROBE: VideoProbe = { durationMs: null, aspectRatio: null, posterBlob: null };

const greatestCommonDivisor = (a: number, b: number): number =>
  b === 0 ? a : greatestCommonDivisor(b, a % b);

const reducedRatio = (width: number, height: number) => {
  const divisor = greatestCommonDivisor(width, height);

  return [width / divisor, height / divisor] as const;
};

const aspectRatioOf = (width: number, height: number) => {
  if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0)) {
    return null;
  }

  const [ratioWidth, ratioHeight] = reducedRatio(width, height);
  const scale = Math.min(1, RATIO_TERM_MAX / Math.max(ratioWidth, ratioHeight));
  const [cappedWidth, cappedHeight] = reducedRatio(
    Math.max(1, Math.round(ratioWidth * scale)),
    Math.max(1, Math.round(ratioHeight * scale)),
  );

  return `${cappedWidth}:${cappedHeight}`;
};

const durationMsOf = (seconds: number) =>
  Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null;

const capturePoster = (video: HTMLVideoElement) =>
  new Promise<Blob | null>((resolve) => {
    try {
      if (video.videoWidth <= 0 || video.videoHeight <= 0) return resolve(null);

      const width = Math.min(POSTER_MAX_WIDTH, video.videoWidth);
      const height = Math.max(1, Math.round((video.videoHeight * width) / video.videoWidth));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext("2d");
      if (!context) return resolve(null);

      context.drawImage(video, 0, 0, width, height);
      canvas.toBlob(resolve, "image/jpeg", POSTER_JPEG_QUALITY);
    } catch {
      resolve(null);
    }
  });

export const probeVideoFile = (file: File) =>
  new Promise<VideoProbe>((resolve) => {
    const session: {
      probe: VideoProbe;
      settled: boolean;
      timeout: ReturnType<typeof setTimeout> | null;
      url: string | null;
      video: HTMLVideoElement | null;
    } = { probe: EMPTY_PROBE, settled: false, timeout: null, url: null, video: null };

    const finish = () => {
      if (session.settled) return;

      session.settled = true;
      if (session.timeout !== null) clearTimeout(session.timeout);

      try {
        session.video?.removeAttribute("src");
        session.video?.load();
      } catch {}

      if (session.url !== null) URL.revokeObjectURL(session.url);
      resolve(session.probe);
    };

    try {
      session.timeout = setTimeout(finish, PROBE_TIMEOUT_MS);

      const video = document.createElement("video");
      session.video = video;

      video.addEventListener(
        "loadedmetadata",
        () => {
          session.probe = {
            durationMs: durationMsOf(video.duration),
            aspectRatio: aspectRatioOf(video.videoWidth, video.videoHeight),
            posterBlob: null,
          };
          video.currentTime = Math.min(POSTER_SEEK_SECONDS, video.duration / 2 || 0);
        },
        { once: true },
      );

      video.addEventListener(
        "seeked",
        () => {
          void capturePoster(video).then((posterBlob) => {
            session.probe = { ...session.probe, posterBlob };
            finish();
          });
        },
        { once: true },
      );

      video.addEventListener("error", finish, { once: true });
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      session.url = URL.createObjectURL(file);
      video.src = session.url;
    } catch {
      finish();
    }
  });
