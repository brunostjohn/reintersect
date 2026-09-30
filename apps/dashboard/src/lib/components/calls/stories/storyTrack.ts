import type { Track } from "livekit-client";

interface StoryTrackOptions {
  readonly hue: number;
  readonly width?: number;
  readonly height?: number;
}

const paint = (canvas: HTMLCanvasElement, hue: number) => {
  const context = canvas.getContext("2d");

  if (context === null) return;

  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);

  gradient.addColorStop(0, `hsl(${hue} 22% 26%)`);
  gradient.addColorStop(1, `hsl(${(hue + 40) % 360} 18% 12%)`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
};

export const storyTrack = (options: StoryTrackOptions) => {
  const attach = (element: HTMLMediaElement) => {
    const canvas = document.createElement("canvas");

    if (typeof canvas.captureStream !== "function") return element;

    canvas.width = options.width ?? 640;
    canvas.height = options.height ?? 360;
    paint(canvas, options.hue);
    element.srcObject = canvas.captureStream(1);

    return element;
  };

  const detach = (element: HTMLMediaElement) => {
    element.srcObject = null;

    return element;
  };

  return { sid: `story-${options.hue}`, attach, detach } as unknown as Track;
};

export const withCameras = <T extends { cameraTrack: Track | null; camEnabled: boolean }>(
  participants: readonly T[],
) =>
  participants.map((participant, index) =>
    index % 2 === 0
      ? { ...participant, cameraTrack: storyTrack({ hue: (index * 47) % 360 }), camEnabled: true }
      : participant,
  );

export const storyStreamTrack = (source: () => MediaStream | null) => {
  const attach = (element: HTMLMediaElement) => {
    element.srcObject = source();

    return element;
  };

  const detach = (element: HTMLMediaElement) => {
    element.srcObject = null;

    return element;
  };

  return { sid: "story-stream", attach, detach } as unknown as Track;
};
