import type { DoorwayMedia, DoorwayPerson } from "./types";
import {
  STORY_AVATAR_IMAGE,
  STORY_AVATAR_TRANSFORMED_AT,
  STORY_DEVICES,
} from "$lib/components/calls/stories/fixtures";

const paintCamera = (canvas: HTMLCanvasElement) => {
  const context = canvas.getContext("2d");

  if (context === null) return;

  const backdrop = context.createLinearGradient(0, 0, canvas.width, canvas.height);

  backdrop.addColorStop(0, "hsl(28 18% 30%)");
  backdrop.addColorStop(1, "hsl(220 14% 14%)");
  context.fillStyle = backdrop;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "hsl(30 12% 52%)";
  context.beginPath();
  context.arc(canvas.width / 2, canvas.height * 0.42, canvas.height * 0.16, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.ellipse(
    canvas.width / 2,
    canvas.height * 1.02,
    canvas.height * 0.36,
    canvas.height * 0.4,
    0,
    0,
    Math.PI * 2,
  );
  context.fill();
};

export const storyCameraStream = () => {
  if (typeof document === "undefined") return null;

  const canvas = document.createElement("canvas");

  if (typeof canvas.captureStream !== "function") return null;

  canvas.width = 1280;
  canvas.height = 720;
  paintCamera(canvas);

  return canvas.captureStream(1);
};

export const storyMedia = (overrides: Partial<DoorwayMedia> = {}): DoorwayMedia => ({
  choice: { mic: true, cam: true, deviceIds: STORY_DEVICES.active },
  devices: STORY_DEVICES,
  stream: storyCameraStream(),
  speakerSelect: true,
  permissionDenied: false,
  ...overrides,
});

const person = (
  identity: string,
  name: string,
  kind: DoorwayPerson["kind"] = "member",
): DoorwayPerson => ({
  identity,
  name,
  kind,
  memberId: kind === "member" ? identity.replace(/^member:/u, "") : null,
  image: null,
  imageTransformedAt: null,
});

export const STORY_PEOPLE: readonly DoorwayPerson[] = [
  {
    ...person("member:grace", "Grace Hopper"),
    image: STORY_AVATAR_IMAGE,
    imageTransformedAt: STORY_AVATAR_TRANSFORMED_AT,
  },
  { ...person("member:alan", "Alan Turing"), image: STORY_AVATAR_IMAGE },
  person("guest:priya", "Priya from Northwind", "guest"),
];

export const STORY_EXTERNAL_PERSON = person(
  "external:actor-dana",
  "Dana Okafor · Rocicorp",
  "external",
);
