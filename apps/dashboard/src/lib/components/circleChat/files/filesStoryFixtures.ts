// i18n-ignore-file: story fixture content standing in for files shared in a launch-week chat
import type { FixturePerson } from "$lib/story/chatPlayground/chatRowFixtures";
import type { FileSource } from "./filesModel";
import { Array, Order } from "effect";
import {
  STORY_ADA,
  STORY_JUN,
  STORY_KAI,
  STORY_MIRA,
  STORY_SAM,
  STORY_THEO,
} from "$lib/components/circleChat/board/boardStoryFixtures";
import { minutesAgo } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { memberIdOf, memberRow } from "$lib/story/chatPlayground/chatRowFixtures";

interface Place {
  readonly postId: string | null;
  readonly title?: string;
  readonly titleSource?: "machine" | "person";
}

interface StoryFileOptions {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly person: FixturePerson;
  readonly minutes: number;
  readonly place: Place;
  readonly size?: readonly [number, number];
  readonly preview?: string;
}

const HOUR = 60;

const DAY = 24 * HOUR;

const PRICING: Place = {
  postId: "post-pricing",
  title: "Drop the annual toggle on pricing",
};
const SAML: Place = {
  postId: "post-saml",
  title: "SAML for the Hexclave pilot",
  titleSource: "person",
};
const DEMO: Place = { postId: "post-demo-video", title: "Demo video cut" };
const LAUNCH: Place = { postId: "post-launch-day", title: "Launch on Tuesday, not Monday" };
const CHAT: Place = { postId: null };

const BLURHASHES = [
  "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  "LGF5]+Yk^6#M@-5c,1J5@[or[Q6.",
  "L6PZfSi_.AyE_3t7t7R**0o#DgR4",
  "LKO2?U%2Tw=w]~RBVZRi};RPxuwH",
] as const;

const seedOf = (text: string) => [...text].reduce((sum, char) => sum + char.charCodeAt(0), 0);

const storyFile = (options: StoryFileOptions): FileSource => ({
  id: options.id,
  fileName: options.fileName,
  mimeType: options.mimeType,
  fileSize: options.fileSize,
  objectUrl: options.mimeType.startsWith("image/")
    ? `unfinished/${options.fileName}`
    : `uploads/${options.fileName}`,
  width: options.size?.[0] ?? null,
  height: options.size?.[1] ?? null,
  blurhash: options.mimeType.startsWith("image/")
    ? (BLURHASHES[seedOf(options.id) % BLURHASHES.length] ?? null)
    : null,
  pageCount: null,
  renderedPageCount: 0,
  imageAnimated: null,
  createdAt: minutesAgo(options.minutes),
  memberId: memberIdOf(options.person.id),
  member: memberRow(options.person),
  comment: {
    id: `message-${options.id}`,
    postId: options.place.postId,
    content:
      options.preview === undefined
        ? undefined
        : {
            type: "doc",
            content: [{ type: "file", attrs: { id: options.id, preview: options.preview } }],
          },
    post:
      options.place.title === undefined
        ? undefined
        : {
            card: {
              titleText: options.place.title,
              titleSource: options.place.titleSource ?? "machine",
            },
          },
  },
});

const photo = (
  seed: string,
  size: readonly [number, number],
  meta: Pick<StoryFileOptions, "person" | "minutes" | "place">,
) =>
  storyFile({
    id: `photo-${seed}`,
    fileName: `${seed}.jpg`,
    mimeType: "image/jpeg",
    fileSize: 1_400_000,
    size,
    ...meta,
  });

const STORY_MEDIA_ROWS: ReadonlyArray<FileSource> = [
  photo("launch-hero", [1600, 900], { person: STORY_MIRA, minutes: 12, place: LAUNCH }),
  photo("pricing-before", [1440, 1024], { person: STORY_ADA, minutes: 40, place: PRICING }),
  photo("pricing-after", [1440, 1024], { person: STORY_ADA, minutes: 41, place: PRICING }),
  photo("standup", [1200, 1600], { person: STORY_THEO, minutes: 2 * HOUR, place: CHAT }),
  photo("whiteboard", [2000, 1000], { person: STORY_KAI, minutes: 3 * HOUR, place: SAML }),
  photo("demo-frame", [1920, 1080], { person: STORY_SAM, minutes: 5 * HOUR, place: DEMO }),
  photo("team-dinner", [1200, 1200], { person: STORY_JUN, minutes: 9 * HOUR, place: CHAT }),
  photo("lisbon", [900, 1600], { person: STORY_MIRA, minutes: 26 * HOUR, place: CHAT }),
  photo("banner", [2400, 800], { person: STORY_SAM, minutes: 27 * HOUR, place: LAUNCH }),
  photo("cafe", [1600, 1200], { person: STORY_ADA, minutes: 30 * HOUR, place: CHAT }),
  storyFile({
    id: "video-demo-cut",
    fileName: "demo-cut-1m25.mp4",
    mimeType: "video/mp4",
    fileSize: 48_000_000,
    size: [1920, 1080],
    person: STORY_SAM,
    minutes: 31 * HOUR,
    place: DEMO,
  }),
  photo("offsite", [1600, 1067], { person: STORY_KAI, minutes: 50 * HOUR, place: CHAT }),
];

const STORY_FILE_ROWS: ReadonlyArray<FileSource> = [
  storyFile({
    id: "doc-maker-comment",
    fileName: "maker-comment.txt",
    mimeType: "text/plain",
    fileSize: 5200,
    person: STORY_ADA,
    minutes: 25,
    place: { postId: "post-maker-comment", title: "Product Hunt maker comment" },
    preview:
      "We built Reintersect because our own Slack turned into a junk drawer. Every decision we made lived in a thread nobody could find a week later. So we stopped asking people to write posts.",
  }),
  storyFile({
    id: "file-saml-metadata",
    fileName: "hexclave-saml-metadata.xml",
    mimeType: "application/xml",
    fileSize: 7400,
    person: STORY_MIRA,
    minutes: 50,
    place: SAML,
  }),
  storyFile({
    id: "file-launch-plan",
    fileName: "launch-plan.pdf",
    mimeType: "application/pdf",
    fileSize: 2_300_000,
    person: STORY_THEO,
    minutes: 3 * HOUR,
    place: LAUNCH,
  }),
  storyFile({
    id: "file-pricing-model",
    fileName: "pricing-model.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    fileSize: 88_000,
    person: STORY_ADA,
    minutes: 4 * HOUR,
    place: PRICING,
  }),
  storyFile({
    id: "file-press-kit",
    fileName: "press-kit.zip",
    mimeType: "application/zip",
    fileSize: 31_000_000,
    person: STORY_JUN,
    minutes: 8 * HOUR,
    place: CHAT,
  }),
  storyFile({
    id: "doc-incident-log",
    fileName: "incident-log.txt",
    mimeType: "text/plain",
    fileSize: 18_400,
    person: STORY_KAI,
    minutes: 28 * HOUR,
    place: CHAT,
  }),
  storyFile({
    id: "file-dpa",
    fileName: "northwind-dpa-redlines.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    fileSize: 412_000,
    person: STORY_THEO,
    minutes: 40 * HOUR,
    place: { postId: "post-northwind", title: "Northwind contract" },
  }),
  storyFile({
    id: "file-launch-deck",
    fileName: "launch-week-all-hands.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    fileSize: 6_800_000,
    person: STORY_MIRA,
    minutes: 4 * DAY,
    place: LAUNCH,
  }),
  storyFile({
    id: "file-brand-guidelines",
    fileName: "reintersect-brand-guidelines-v3-final-final-for-print-and-web.pdf",
    mimeType: "application/pdf",
    fileSize: 14_200_000,
    person: STORY_JUN,
    minutes: 12 * DAY,
    place: CHAT,
  }),
  storyFile({
    id: "file-q3-numbers",
    fileName: "q3-signups-by-channel.csv",
    mimeType: "text/csv",
    fileSize: 64_000,
    person: STORY_SAM,
    minutes: 45 * DAY,
    place: PRICING,
  }),
];

export const STORY_ALL_ROWS: ReadonlyArray<FileSource> = Array.sort(
  [...STORY_MEDIA_ROWS, ...STORY_FILE_ROWS],
  Order.reverse(Order.mapInput(Order.number, ({ createdAt }: FileSource) => createdAt)),
);

export const storyManyFiles = (count: number) =>
  Array.makeBy(count, (index) =>
    storyFile({
      id: `file-archive-${index}`,
      fileName: `standup-notes-${index + 1}.pdf`,
      mimeType: "application/pdf",
      fileSize: 120_000 + index * 512,
      person: [STORY_ADA, STORY_KAI, STORY_MIRA, STORY_THEO][index % 4] ?? STORY_ADA,
      minutes: 30 + index * 6 * HOUR,
      place: index % 3 === 0 ? CHAT : SAML,
    }),
  );

const PHOTO_SIZES: ReadonlyArray<readonly [number, number]> = [
  [1600, 900],
  [1200, 1600],
  [1440, 1024],
  [2000, 1000],
  [1200, 1200],
  [900, 1600],
  [2400, 800],
  [1600, 1200],
  [1080, 1350],
];

export const storyManyPhotos = (count: number) =>
  Array.makeBy(count, (index) =>
    photo(`archive-${index}`, PHOTO_SIZES[index % PHOTO_SIZES.length] ?? [1600, 900], {
      person: [STORY_ADA, STORY_KAI, STORY_MIRA, STORY_THEO][index % 4] ?? STORY_ADA,
      minutes: 30 + index * 2 * HOUR,
      place: index % 3 === 0 ? CHAT : DEMO,
    }),
  );

const SPLIT_DAY_ITEMS = 80;

const SPLIT_DAY_PHOTO_EVERY = 4;

const PHOTO_DAY_PHOTOS = 14;

const sizeAt = (index: number) => PHOTO_SIZES[index % PHOTO_SIZES.length] ?? [1600, 900];

const personAt = (index: number) =>
  [STORY_ADA, STORY_KAI, STORY_MIRA, STORY_THEO][index % 4] ?? STORY_ADA;

export const storySplitDay = () =>
  Array.makeBy(SPLIT_DAY_ITEMS, (index) => {
    const minutes = 3 * DAY + index * 5;

    return index % SPLIT_DAY_PHOTO_EVERY === 0
      ? photo(`split-${index}`, sizeAt(index), {
          person: personAt(index),
          minutes,
          place: DEMO,
        })
      : storyFile({
          id: `file-split-${index}`,
          fileName: `shot-list-${index}.pdf`,
          mimeType: "application/pdf",
          fileSize: 240_000,
          person: personAt(index),
          minutes,
          place: DEMO,
        });
  });

export const storyPhotoDay = () => [
  storyFile({
    id: "file-photo-day-brief",
    fileName: "offsite-brief.pdf",
    mimeType: "application/pdf",
    fileSize: 420_000,
    person: STORY_MIRA,
    minutes: 45,
    place: CHAT,
  }),
  ...Array.makeBy(PHOTO_DAY_PHOTOS, (index) =>
    photo(`offsite-${index}`, sizeAt(index), {
      person: personAt(index),
      minutes: 3 * DAY + index * 20,
      place: CHAT,
    }),
  ),
  storyFile({
    id: "file-photo-day-budget",
    fileName: "offsite-budget.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    fileSize: 64_000,
    person: STORY_SAM,
    minutes: 40 * DAY,
    place: CHAT,
  }),
];
