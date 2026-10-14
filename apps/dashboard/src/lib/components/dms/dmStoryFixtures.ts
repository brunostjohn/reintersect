// i18n-ignore-file: story fixture content standing in for direct messages
import type { DmCallPhase } from "@reintersect/zero/mutations";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { TrayFileSource } from "$lib/components/circleChat/rowContent";
import type { DmCallSource, DmMessageSource } from "./chatRows";
import { Array, Option, Order, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";

export type DmStoryState = "loading" | "error" | "empty" | "populated";

export const DM_STORY_NOW = Date.parse("2026-10-09T15:00:00Z");

const MINUTE = 60_000;

const RUN_LENGTHS = [3, 1, 2, 4, 1, 2] as const;

export interface DmStoryPerson {
  readonly id: string;
  readonly user: {
    readonly firstName: string;
    readonly lastName: string;
    readonly image: null;
    readonly imageTransformedAt: null;
  };
}

const person = (id: string, firstName: string, lastName: string): DmStoryPerson => ({
  id,
  user: { firstName, lastName, image: null, imageTransformedAt: null },
});

export const DM_STORY_PARTNER = person("member-alex", "Alex", "Morgan");

export const DM_STORY_VIEWER = person("member-story", "Sam", "Rivera");

export interface DmStoryMessage extends DmMessageSource {
  readonly fromMember: DmStoryPerson;
  readonly toMember: DmStoryPerson;
}

interface DmStoryCall {
  readonly callId: string;
  readonly phase: DmCallPhase;
  readonly state: DmCallSource | null;
}

interface DmStoryReaction {
  readonly emoji: string;
  readonly by: DmStoryPerson;
}

export interface DmStoryMessageOptions {
  readonly id: string;
  readonly from: DmStoryPerson;
  readonly to?: DmStoryPerson;
  readonly at: number;
  readonly text?: string;
  readonly content?: unknown;
  readonly edited?: boolean;
  readonly replyTo?: DmStoryMessage;
  readonly attachments?: ReadonlyArray<TrayFileSource>;
  readonly reactions?: ReadonlyArray<DmStoryReaction>;
  readonly call?: DmStoryCall;
}

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

export const textContent = (...lines: ReadonlyArray<string>) => ({
  type: "doc",
  content: Array.map(lines, paragraph),
});

const counterpartOf = (from: DmStoryPerson) =>
  from.id === DM_STORY_PARTNER.id ? DM_STORY_VIEWER : DM_STORY_PARTNER;

export const dmStoryMessage = ({
  id,
  from,
  to = counterpartOf(from),
  at,
  text = "",
  content = textContent(text),
  edited = false,
  replyTo,
  attachments = [],
  reactions = [],
  call,
}: DmStoryMessageOptions): DmStoryMessage => ({
  id,
  kind: call === undefined ? "message" : "call",
  content: call === undefined ? content : { type: "doc", content: [] },
  createdAt: at,
  updatedAt: edited ? at + MINUTE : at,
  editedAt: edited ? at + MINUTE : null,
  fromMemberId: from.id,
  toMemberId: to.id,
  fromMember: from,
  toMember: to,
  callId: call?.callId ?? null,
  systemData: call === undefined ? null : { type: "call", phase: call.phase },
  call: call?.state ?? null,
  replyToMessageId: replyTo?.id ?? null,
  replyToMessage: replyTo ?? null,
  attachments,
  reactions: Array.map(reactions, ({ emoji, by }, index) => ({
    id: `${id}-reaction-${index}`,
    emoji,
    member: { id: by.id, user: { id: `user-${by.id}`, ...by.user } },
  })),
});

const LONG_TEXT =
  "Following up on the launch checklist: the pricing page is live, invite emails land in the inbox again, and the demo cut is down to a minute twenty five.";

const SENDER_CYCLE = Array.flatMap(RUN_LENGTHS, (length, run) =>
  Array.replicate(run % 2 === 0 ? DM_STORY_PARTNER : DM_STORY_VIEWER, length),
);

const senderAt = (index: number) => SENDER_CYCLE[index % SENDER_CYCLE.length] ?? DM_STORY_PARTNER;

export const dmStoryMessages = (count: number) =>
  Array.makeBy(count, (index) =>
    dmStoryMessage({
      id: `message-${index}`,
      from: senderAt(index),
      at: DM_STORY_NOW - (count - index) * 3 * MINUTE,
      text: index % 5 === 0 ? LONG_TEXT : `Message ${index + 1}`,
      reactions: index % 7 === 3 ? [{ emoji: "👍", by: DM_STORY_VIEWER }] : [],
    }),
  );

const minutesAgo = (minutes: number) => DM_STORY_NOW - minutes * MINUTE;

const CONTRACT = dmStoryMessage({
  id: "dm-contract",
  from: DM_STORY_PARTNER,
  at: minutesAgo(52),
  text: "Venue sent the contract back with our changes.",
});

export const DM_STORY_THREAD: ReadonlyArray<DmStoryMessage> = [
  CONTRACT,
  dmStoryMessage({
    id: "dm-terrace",
    from: DM_STORY_PARTNER,
    at: minutesAgo(51),
    text: "They moved the dinner to the terrace, same price.",
  }),
  dmStoryMessage({
    id: "dm-final",
    from: DM_STORY_VIEWER,
    at: minutesAgo(40),
    text: "Great, send it over when it's final.",
    reactions: [{ emoji: "👍", by: DM_STORY_PARTNER }],
  }),
  dmStoryMessage({
    id: "dm-gif",
    from: DM_STORY_PARTNER,
    at: minutesAgo(39),
    content: {
      type: "doc",
      content: [
        {
          type: "image",
          attrs: { src: "https://picsum.photos/seed/dm-terrace-gif/320/200", alt: "Terrace" },
        },
      ],
    },
  }),
  dmStoryMessage({
    id: "dm-signed",
    from: DM_STORY_VIEWER,
    at: minutesAgo(12),
    text: "Signed, it's in your inbox.",
    replyTo: CONTRACT,
  }),
  dmStoryMessage({
    id: "dm-hold",
    from: DM_STORY_PARTNER,
    at: minutesAgo(4),
    text: "Thanks! They hold the date until 5, so we're good.",
    edited: true,
  }),
];

interface UploadOptions {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly size?: readonly [number, number];
  readonly blurhash?: string;
}

const upload = (options: UploadOptions): TrayFileSource => ({
  id: options.id,
  fileName: options.fileName,
  mimeType: options.mimeType,
  fileSize: options.fileSize,
  objectUrl: `unfinished/${options.fileName}`,
  width: options.size?.[0] ?? null,
  height: options.size?.[1] ?? null,
  blurhash: options.blurhash ?? null,
  pageCount: null,
  renderedPageCount: 0,
  imageAnimated: null,
});

const uploadNode = (type: "image" | "file" | "video", file: TrayFileSource) => ({
  type,
  attrs: { id: file.id, src: file.id, title: file.fileName },
});

const TERRACE_PHOTO = upload({
  id: "upload-terrace",
  fileName: "terrace.jpg",
  mimeType: "image/jpeg",
  fileSize: 1_400_000,
  size: [1600, 1000],
  blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
});

const WALKTHROUGH = upload({
  id: "upload-walkthrough",
  fileName: "venue-walkthrough.mp4",
  mimeType: "video/mp4",
  fileSize: 38_000_000,
  size: [1920, 1080],
});

const CONTRACT_PDF = upload({
  id: "upload-contract",
  fileName: "venue-contract.pdf",
  mimeType: "application/pdf",
  fileSize: 820_000,
});

const SEATING = upload({
  id: "upload-seating",
  fileName: "seating-notes.txt",
  mimeType: "text/plain",
  fileSize: 2100,
});

const withUploads = (text: string, files: ReadonlyArray<TrayFileSource>) => ({
  type: "doc",
  content: [
    paragraph(text),
    ...Array.map(files, (file) =>
      uploadNode(file.mimeType.startsWith("video/") ? "video" : "image", file),
    ),
  ],
});

export const DM_STORY_ATTACHMENTS: ReadonlyArray<DmStoryMessage> = [
  dmStoryMessage({
    id: "dm-photo",
    from: DM_STORY_PARTNER,
    at: minutesAgo(30),
    content: withUploads("This is the terrace.", [TERRACE_PHOTO]),
    attachments: [TERRACE_PHOTO],
  }),
  dmStoryMessage({
    id: "dm-video",
    from: DM_STORY_PARTNER,
    at: minutesAgo(29),
    content: withUploads("Quick walkthrough from this morning.", [WALKTHROUGH]),
    attachments: [WALKTHROUGH],
  }),
  dmStoryMessage({
    id: "dm-files",
    from: DM_STORY_VIEWER,
    at: minutesAgo(20),
    content: {
      type: "doc",
      content: [
        paragraph("Contract and my seating notes."),
        uploadNode("file", CONTRACT_PDF),
        uploadNode("file", SEATING),
      ],
    },
    attachments: [CONTRACT_PDF, SEATING],
  }),
  dmStoryMessage({
    id: "dm-legacy-photo",
    from: DM_STORY_PARTNER,
    at: minutesAgo(10),
    content: {
      type: "doc",
      content: [
        paragraph("Older upload, sent before attachments were linked."),
        {
          type: "image",
          attrs: { id: "upload-legacy", src: "https://picsum.photos/seed/dm-legacy/640/400" },
        },
      ],
    },
  }),
];

const callState = (overrides: Partial<DmCallSource>): DmCallSource => ({
  status: "ended",
  ringOutcome: "answered",
  startedAt: null,
  durationSeconds: null,
  liveHeadline: null,
  summary: null,
  ...overrides,
});

export const DM_STORY_CALLS: ReadonlyArray<DmStoryMessage> = [
  dmStoryMessage({
    id: "dm-call-ended",
    from: DM_STORY_VIEWER,
    at: minutesAgo(180),
    call: {
      callId: "call-ended",
      phase: "ended",
      state: callState({ durationSeconds: 754 }),
    },
  }),
  dmStoryMessage({
    id: "dm-call-recap",
    from: DM_STORY_VIEWER,
    at: minutesAgo(170),
    call: {
      callId: "call-ended",
      phase: "recap",
      state: callState({
        durationSeconds: 754,
        liveHeadline: "Terrace dinner is booked; Alex sends the signed contract by Friday.",
      }),
    },
  }),
  dmStoryMessage({
    id: "dm-call-missed",
    from: DM_STORY_PARTNER,
    at: minutesAgo(90),
    call: {
      callId: "call-missed",
      phase: "missed",
      state: callState({ ringOutcome: "missed" }),
    },
  }),
  dmStoryMessage({
    id: "dm-call-declined",
    from: DM_STORY_PARTNER,
    at: minutesAgo(60),
    call: {
      callId: "call-declined",
      phase: "ended",
      state: callState({ ringOutcome: "declined" }),
    },
  }),
  dmStoryMessage({
    id: "dm-call-no-answer",
    from: DM_STORY_VIEWER,
    at: minutesAgo(45),
    call: {
      callId: "call-no-answer",
      phase: "missed",
      state: callState({ ringOutcome: "missed" }),
    },
  }),
  dmStoryMessage({
    id: "dm-call-live",
    from: DM_STORY_PARTNER,
    at: minutesAgo(2),
    call: {
      callId: "call-live",
      phase: "started",
      state: callState({ status: "live", ringOutcome: "answered", startedAt: minutesAgo(2) }),
    },
  }),
];

const PageArgs = Schema.Struct({
  id: Schema.optional(Schema.String),
  dir: Schema.optional(Schema.Literal("forward", "backward")),
  limit: Schema.optional(Schema.Number),
  start: Schema.optional(
    Schema.NullOr(Schema.Struct({ id: Schema.String, createdAt: Schema.Number })),
  ),
});

const decodeArgs = Schema.decodeUnknownOption(PageArgs);

const byCreatedAt = Order.mapInput(Order.number, ({ createdAt }: DmStoryMessage) => createdAt);

const page = (messages: ReadonlyArray<DmStoryMessage>, args: unknown) => {
  const options = Option.getOrUndefined(decodeArgs(args));
  const sorted = Array.sort(messages, byCreatedAt);
  const ordered = options?.dir === "backward" ? Array.reverse(sorted) : sorted;
  const startId = options?.start?.id ?? null;
  const index = startId === null ? -1 : ordered.findIndex((message) => message.id === startId);

  return ordered.slice(index + 1, index + 1 + (options?.limit ?? ordered.length));
};

interface DmViewOptions {
  readonly state: DmStoryState;
  readonly messages: ReadonlyArray<DmStoryMessage>;
  readonly unreadCount?: number;
  readonly partner?: DmStoryPerson;
}

export const dmViewFor =
  ({ state, messages, unreadCount = 0, partner = DM_STORY_PARTNER }: DmViewOptions) =>
  (queryName: string | undefined, args: unknown): StoryZeroView => {
    if (queryName === "people.conversation") {
      return { current: { unreadCount }, details: COMPLETE };
    }
    if (queryName === "people.person") {
      return { current: { ...partner, subtitle: null }, details: COMPLETE };
    }
    if (queryName !== "people.messagesPaginated" && queryName !== "people.oneSingularMessage") {
      return { current: undefined, details: COMPLETE };
    }
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    const rows = state === "empty" ? [] : messages;
    if (queryName === "people.oneSingularMessage") {
      const id = Option.getOrUndefined(decodeArgs(args))?.id;
      return { current: rows.find((message) => message.id === id), details: COMPLETE };
    }

    return { current: page(rows, args), details: COMPLETE };
  };
