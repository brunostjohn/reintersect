import type { ChatAuthor } from "$lib/components/circleChat/types";
import type { FilePlace } from "./filesModel";
import { Match } from "effect";

export const FILES_GROUPINGS = ["date", "conversation", "person"] as const;

export type FilesGrouping = (typeof FILES_GROUPINGS)[number];

export type RecentDay = "today" | "yesterday" | "week";

export type ConversationPlace = Extract<FilePlace, { readonly kind: "conversation" }>;

export type FilesHeading =
  | { readonly kind: "day"; readonly day: RecentDay }
  | { readonly kind: "month"; readonly at: number }
  | { readonly kind: "place"; readonly place: ConversationPlace | null }
  | { readonly kind: "person"; readonly person: ChatAuthor };

export interface FilesGroup {
  readonly key: string;
  readonly heading: FilesHeading;
}

export interface SharedItem {
  readonly sharedAt: number;
  readonly sharedBy: ChatAuthor;
  readonly place: FilePlace | null;
}

interface GroupOptions {
  readonly grouping: FilesGrouping;
  readonly now: number;
}

export interface GroupStart {
  readonly starts: boolean;
  readonly first: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const WEEK_DAYS = 6;

const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);

const monthKey = (at: number) => {
  const date = new Date(at);

  return `${date.getFullYear()}-${date.getMonth() + 1}`;
};

const recentDay = (at: number, now: number): RecentDay | null => {
  const today = startOfDay(now);

  if (at >= today) return "today";
  if (at >= today - DAY_MS) return "yesterday";
  if (at >= today - WEEK_DAYS * DAY_MS) return "week";

  return null;
};

const byDate = (at: number, now: number): FilesGroup => {
  const day = recentDay(at, now);

  return day === null
    ? { key: `month:${monthKey(at)}`, heading: { kind: "month", at } }
    : { key: `day:${day}`, heading: { kind: "day", day } };
};

export const filesGroupOf = (item: SharedItem, { grouping, now }: GroupOptions) =>
  Match.value(grouping).pipe(
    Match.when("date", () => byDate(item.sharedAt, now)),
    Match.when(
      "conversation",
      (): FilesGroup => ({
        key: item.place?.kind === "conversation" ? `place:${item.place.postId}` : "place:chat",
        heading: { kind: "place", place: item.place?.kind === "conversation" ? item.place : null },
      }),
    ),
    Match.orElse(
      (): FilesGroup => ({
        key: `person:${item.sharedBy.actorId}`,
        heading: { kind: "person", person: item.sharedBy },
      }),
    ),
  );

export const groupStart = (
  group: FilesGroup,
  previous: FilesGroup | null | undefined,
): GroupStart => ({
  starts: previous === undefined || (previous !== null && previous.key !== group.key),
  first: previous === undefined,
});
