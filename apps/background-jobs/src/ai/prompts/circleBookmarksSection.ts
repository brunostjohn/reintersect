import { Array } from "effect";
import { promptContextValue } from "./contextValue";

export const CIRCLE_BOOKMARKS_HEADING = "## Circle bookmarks";

export interface CircleBookmarkEntry {
  readonly name: string;
  readonly href: string;
  readonly folder: string | null;
}

export interface CircleBookmarksOptions {
  readonly circleName: string;
  readonly bookmarks: ReadonlyArray<CircleBookmarkEntry>;
}

const circleBookmarksIntro = (circleName: string) =>
  [
    `${promptContextValue(circleName)} keeps these bookmarks, and this run started from that circle.`,
    "They are links the team chose to keep close, so some will have nothing to do with this task.",
    "When one matches what you are working on, go there first, through the connected app it belongs to or the browser, instead of searching for the source.",
    "Do not repeat the list unless someone asks for it.",
  ].join(" ");

const linkLine = ({ name, href }: CircleBookmarkEntry, indent: string) =>
  `${indent}- ${promptContextValue(name)}: ${href}`;

const groupLines = (group: Array.NonEmptyReadonlyArray<CircleBookmarkEntry>) => {
  const { folder } = Array.headNonEmpty(group);

  if (folder === null) return Array.map(group, (bookmark) => linkLine(bookmark, ""));

  return [
    `- ${promptContextValue(folder)}`,
    ...Array.map(group, (bookmark) => linkLine(bookmark, "  ")),
  ];
};

export const circleBookmarksSection = ({ circleName, bookmarks }: CircleBookmarksOptions) =>
  Array.match(bookmarks, {
    onEmpty: () => "",
    onNonEmpty: (entries) =>
      [
        CIRCLE_BOOKMARKS_HEADING,
        circleBookmarksIntro(circleName),
        Array.flatMap(
          Array.groupWith(entries, (left, right) => left.folder === right.folder),
          groupLines,
        ).join("\n"),
      ].join("\n\n"),
  });
