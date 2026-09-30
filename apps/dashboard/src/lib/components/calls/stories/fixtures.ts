// i18n-ignore-file: Storybook fixture data, never rendered by the app

import type { JSONContent } from "@tiptap/core";
import type {
  CallCatchUp,
  CallChatMessage,
  CallDevices,
  CallHeadline,
  CallMeta,
  CallMoment,
  CallParticipantView,
} from "$lib/components/calls/types";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { APOLLO_IMAGE_ORIGIN } from "$lib/pwa/runtimeImageCache";

export const STORY_NOW = new Date("2026-09-23T15:00:00.000Z").getTime();

export const STORY_META: CallMeta = {
  circleEmoji: "🚀",
  circleName: "Launch",
  conversationTitle: "Pricing page before the beta opens",
};

export const STORY_GUEST_META: CallMeta = {
  circleEmoji: "",
  circleName: "",
  conversationTitle: "Call with Acme",
};

export const STORY_AVATAR_TRANSFORMED_AT = 1_756_000_000_000;

export const STORY_AVATAR_KEY = "storybook/avatars/ada.png";

export const STORY_AVATAR_IMAGE = `${APOLLO_IMAGE_ORIGIN}/${STORY_AVATAR_KEY}`;

export const STORY_TRANSFORMED_AVATAR = {
  image: STORY_AVATAR_IMAGE,
  imageTransformedAt: STORY_AVATAR_TRANSFORMED_AT,
  imageSrcset: buildAvatarSrcset({
    image: STORY_AVATAR_IMAGE,
    imageTransformedAt: STORY_AVATAR_TRANSFORMED_AT,
  }),
};

export const STORY_PENDING_AVATAR = {
  image: STORY_AVATAR_IMAGE,
  imageTransformedAt: null,
  imageSrcset: undefined,
};

const storyAvatar = (index: number) => {
  if (index === 1) return STORY_TRANSFORMED_AVATAR;
  if (index === 2) return STORY_PENDING_AVATAR;

  return {};
};

const NAMES = [
  "Ada Lovelace",
  "Grace Hopper",
  "Alan Turing",
  "Katherine Johnson",
  "Margaret Hamilton",
  "Claude Shannon",
  "Hedy Lamarr",
  "Barbara Liskov",
  "Donald Knuth",
  "Frances Allen",
  "Edsger Dijkstra",
  "Radia Perlman",
  "John McCarthy",
  "Shafi Goldwasser",
  "Ken Thompson",
  "Annie Easley",
  "Tim Berners-Lee",
  "Joan Clarke",
  "Dennis Ritchie",
  "Mary Jackson",
] as const;

export const makeParticipant = (
  overrides: Partial<CallParticipantView> & Pick<CallParticipantView, "identity" | "name">,
): CallParticipantView => ({
  kind: "member",
  memberId: overrides.identity.replace(/^member:/u, ""),
  image: null,
  imageTransformedAt: null,
  imageSrcset: undefined,
  isLocal: false,
  cameraTrack: null,
  screenTrack: null,
  micTrack: null,
  screenAudioTrack: null,
  micEnabled: true,
  camEnabled: false,
  isSpeaking: false,
  quality: "good",
  awayUntilMs: null,
  ...overrides,
});

export const makeParticipants = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    makeParticipant({
      identity: index === 0 ? "member:self" : `member:story-${index}`,
      name: NAMES[index % NAMES.length] ?? "Member",
      isLocal: index === 0,
      micEnabled: index % 3 !== 2,
      ...storyAvatar(index),
    }),
  );

export const GUEST_PARTICIPANT = makeParticipant({
  identity: "guest:visitor",
  name: "Priya from Northwind",
  kind: "guest",
  memberId: null,
});

export const AGENT_PARTICIPANT = makeParticipant({
  identity: "agent:notetaker",
  name: "Notetaker",
  kind: "agent",
  memberId: null,
});

const device = (kind: MediaDeviceKind, deviceId: string, label: string): MediaDeviceInfo => ({
  kind,
  deviceId,
  label,
  groupId: deviceId,
  toJSON: () => ({ kind, deviceId, label }),
});

export const STORY_DEVICES: CallDevices = {
  audioinput: [
    device("audioinput", "mic-built-in", "MacBook Pro Microphone"),
    device("audioinput", "mic-usb", "Shure MV7"),
  ],
  videoinput: [
    device("videoinput", "cam-built-in", "FaceTime HD Camera"),
    device("videoinput", "cam-desk", "Continuity Camera"),
  ],
  audiooutput: [
    device("audiooutput", "out-built-in", "MacBook Pro Speakers"),
    device("audiooutput", "out-headphones", "AirPods Pro"),
  ],
  active: { audioinput: "mic-built-in", videoinput: "cam-built-in", audiooutput: "out-built-in" },
};

export const storyChatBody = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export const STORY_CHAT: readonly CallChatMessage[] = [
  {
    id: "chat-1",
    participantId: "participant-grace",
    kind: "member",
    memberId: "story-1",
    name: "Grace Hopper",
    image: null,
    imageTransformedAt: null,
    body: storyChatBody("Dropping the pricing doc link here so it stays with the call."),
    createdAt: STORY_NOW - 9 * 60_000,
    reactions: [],
  },
  {
    id: "chat-2",
    participantId: "participant-priya",
    kind: "guest",
    memberId: null,
    name: "Priya from Northwind",
    image: null,
    imageTransformedAt: null,
    body: storyChatBody("Thanks. Can we look at the annual toggle next?"),
    createdAt: STORY_NOW - 6 * 60_000,
    reactions: [],
  },
  {
    id: "chat-3",
    participantId: "participant-ada",
    kind: "member",
    memberId: "self",
    name: "Ada Lovelace",
    image: null,
    imageTransformedAt: null,
    body: storyChatBody("Yes, sharing it in a second. 👍"),
    createdAt: STORY_NOW - 2 * 60_000,
    reactions: [],
  },
];

export const STORY_AWAY_MINUTES = 10;

export const storyAwayUntil = () => Date.now() + STORY_AWAY_MINUTES * 60_000;

export const STORY_HEADLINE: CallHeadline = { text: "on the pricing page now", atMs: 26 * 60_000 };

const STORY_AGREEMENT: CallMoment = {
  id: "moment-agreement",
  kind: "agreement",
  atMs: 21 * 60_000,
  seq: 41,
  participantIdentity: "member:story-1",
  name: "Grace Hopper",
  text: "So we agree, the annual price shows before anyone clicks.",
  mentionedMemberId: null,
};

const STORY_PROMISE: CallMoment = {
  id: "moment-promise",
  kind: "promise",
  atMs: 23 * 60_000,
  seq: 52,
  participantIdentity: "member:story-2",
  name: "Alan Turing",
  text: "I'll draft the savings line tonight.",
  mentionedMemberId: null,
};

const STORY_MENTION: CallMoment = {
  id: "moment-mention",
  kind: "mention",
  atMs: 25 * 60_000,
  seq: 60,
  participantIdentity: "member:story-1",
  name: "Grace Hopper",
  text: "Ada will know whether the invite email changes.",
  mentionedMemberId: "self",
};

export const STORY_MOMENTS: readonly CallMoment[] = [STORY_AGREEMENT, STORY_PROMISE, STORY_MENTION];

const storyLine = ({ id, kind, text, name, atMs, seq }: CallMoment, mine: boolean) => ({
  id,
  kind,
  text,
  name,
  atMs,
  seq,
  mine,
});

export const STORY_RETURNED_CATCH_UP: CallCatchUp = {
  headline: STORY_HEADLINE,
  lines: [
    storyLine(STORY_MENTION, true),
    storyLine(STORY_AGREEMENT, false),
    storyLine(STORY_PROMISE, false),
  ],
  listened: true,
};
