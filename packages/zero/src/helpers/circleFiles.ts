import type { ExpressionBuilder, LiveSchema, Query } from "@reintersect/database/zero";
import type { CircleChatScope } from "./circleChat";
import {
  DOCUMENT_MIME_TYPES,
  EXTENSIONLESS_TEXT_NAMES,
  FILE_PREVIEW_EXTENSIONS,
  OOXML_PREFIX,
  PRESENTATION_MIME_TYPES,
  SPREADSHEET_MIME_TYPES,
  TEXT_MIME_TYPES,
} from "@reintersect/effect/types";
import { Array, Match, type Record, Schema } from "effect";
import { visibleComment } from "./comment";
import { ilikeContains } from "./search";

export const CircleFileTypeSchema = Schema.Literal(
  "media",
  "pdf",
  "doc",
  "sheet",
  "slides",
  "other",
);

export type CircleFileType = typeof CircleFileTypeSchema.Type;

export const CIRCLE_FILES_ORDER = ["createdAt", "id"] as const;

type FileConditions = ExpressionBuilder<"fileUpload", LiveSchema>;

type FileCondition = ReturnType<FileConditions["or"]>;

type PreviewKind = keyof typeof FILE_PREVIEW_EXTENSIONS;

const MIME_KIND_ORDER = [
  "image",
  "pdf",
  "audio",
  "font",
  "document",
  "spreadsheet",
  "presentation",
  "iwork",
  "text",
] as const satisfies ReadonlyArray<PreviewKind>;

const LISTED_KINDS = [
  "image",
  "pdf",
  "document",
  "spreadsheet",
  "presentation",
  "iwork",
  "text",
] as const satisfies ReadonlyArray<PreviewKind>;

const OTHER_KINDS = ["audio", "font"] as const satisfies ReadonlyArray<PreviewKind>;

const MIME_PREFIXES: Record.ReadonlyRecord<PreviewKind, ReadonlyArray<string>> = {
  image: ["image/"],
  pdf: [],
  audio: ["audio/"],
  font: ["font/", "application/font-", "application/x-font-"],
  document: [`${OOXML_PREFIX}wordprocessingml.`],
  spreadsheet: [`${OOXML_PREFIX}spreadsheetml.`],
  presentation: [`${OOXML_PREFIX}presentationml.`],
  iwork: ["application/vnd.apple."],
  text: ["text/"],
};

const MIME_TYPES: Record.ReadonlyRecord<PreviewKind, ReadonlyArray<string>> = {
  image: [],
  pdf: ["application/pdf"],
  audio: [],
  font: [],
  document: DOCUMENT_MIME_TYPES,
  spreadsheet: SPREADSHEET_MIME_TYPES,
  presentation: PRESENTATION_MIME_TYPES,
  iwork: [],
  text: TEXT_MIME_TYPES,
};

const KEYNOTE_EXTENSION = "key";

const likeLiteral = (value: string) => value.replace(/[\\%_]/g, "\\$&");

const mimeStartsWith = ({ cmp }: FileConditions, prefix: string) =>
  cmp("mimeType", "ILIKE", `${likeLiteral(prefix)}%`);

const mimeIs = ({ cmp, or }: FileConditions, mimeType: string) =>
  or(
    cmp("mimeType", "ILIKE", likeLiteral(mimeType)),
    cmp("mimeType", "ILIKE", `${likeLiteral(mimeType)};%`),
    cmp("mimeType", "ILIKE", `${likeLiteral(mimeType)} %`),
  );

const mimeMatches = (conditions: FileConditions, kind: PreviewKind) =>
  conditions.or(
    ...Array.map(MIME_PREFIXES[kind], (prefix) => mimeStartsWith(conditions, prefix)),
    ...Array.map(MIME_TYPES[kind], (mimeType) => mimeIs(conditions, mimeType)),
  );

const mimeKindIs = (conditions: FileConditions, kind: PreviewKind) =>
  conditions.and(
    mimeMatches(conditions, kind),
    ...Array.map(
      Array.takeWhile(MIME_KIND_ORDER, (earlier) => earlier !== kind),
      (earlier) => conditions.not(mimeMatches(conditions, earlier)),
    ),
  );

const bareNameIs = ({ cmp, or }: FileConditions, name: string) =>
  or(
    cmp("fileName", "ILIKE", likeLiteral(name)),
    cmp("fileName", "ILIKE", `%/${likeLiteral(name)}`),
    cmp("fileName", "ILIKE", `%${likeLiteral("\\")}${likeLiteral(name)}`),
  );

const extensionIs = (conditions: FileConditions, extension: string) => {
  const named = conditions.cmp("fileName", "ILIKE", `%.${likeLiteral(extension)}`);

  return extension === KEYNOTE_EXTENSION
    ? conditions.and(named, conditions.not(mimeStartsWith(conditions, "text/")))
    : named;
};

const extensionOf = (conditions: FileConditions, kind: PreviewKind) =>
  conditions.or(
    ...Array.map(FILE_PREVIEW_EXTENSIONS[kind], (extension) => extensionIs(conditions, extension)),
    ...(kind === "text"
      ? Array.map(EXTENSIONLESS_TEXT_NAMES, (name) => bareNameIs(conditions, name))
      : []),
  );

const unknownExtension = (conditions: FileConditions) =>
  conditions.not(
    conditions.or(...Array.map(MIME_KIND_ORDER, (kind) => extensionOf(conditions, kind))),
  );

const previewKindIn = (conditions: FileConditions, kinds: ReadonlyArray<PreviewKind>) =>
  conditions.or(
    ...Array.map(kinds, (kind) => extensionOf(conditions, kind)),
    conditions.and(
      unknownExtension(conditions),
      conditions.or(...Array.map(kinds, (kind) => mimeKindIs(conditions, kind))),
    ),
  );

const unlistedPreviewKind = (conditions: FileConditions) =>
  conditions.or(
    ...Array.map(OTHER_KINDS, (kind) => extensionOf(conditions, kind)),
    conditions.and(
      unknownExtension(conditions),
      conditions.not(
        conditions.or(...Array.map(LISTED_KINDS, (kind) => mimeMatches(conditions, kind))),
      ),
    ),
  );

const fileTypeIs = (conditions: FileConditions, type: CircleFileType): FileCondition => {
  const video = conditions.cmp("mimeType", "LIKE", "video/%");
  const notVideo = (condition: FileCondition) => conditions.and(conditions.not(video), condition);

  return Match.value(type).pipe(
    Match.when("media", () => conditions.or(video, previewKindIn(conditions, ["image"]))),
    Match.when("pdf", () => notVideo(previewKindIn(conditions, ["pdf"]))),
    Match.when("doc", () => notVideo(previewKindIn(conditions, ["document", "text", "iwork"]))),
    Match.when("sheet", () => notVideo(previewKindIn(conditions, ["spreadsheet"]))),
    Match.when("slides", () => notVideo(previewKindIn(conditions, ["presentation"]))),
    Match.when("other", () => notVideo(unlistedPreviewKind(conditions))),
    Match.exhaustive,
  );
};

export const inCircleFileType =
  (type: CircleFileType | undefined) => (q: Query<"fileUpload", LiveSchema>) =>
    type === undefined ? q : q.where((conditions) => fileTypeIs(conditions, type));

export const matchingCircleFileSearch =
  (search: string | undefined) => (q: Query<"fileUpload", LiveSchema>) => {
    if (search === undefined) return q;

    const pattern = ilikeContains(search);

    return q.where(({ cmp, exists, or }) =>
      or(
        cmp("fileName", "ILIKE", pattern),
        exists("member", (member) =>
          member.whereExists("user", (user) =>
            user.where(({ cmp: userCmp, or: userOr }) =>
              userOr(
                userCmp("name", "ILIKE", pattern),
                userCmp("firstName", "ILIKE", pattern),
                userCmp("lastName", "ILIKE", pattern),
              ),
            ),
          ),
        ),
        exists("comment", (comment) =>
          comment.whereExists("post", (post) =>
            post.whereExists("card", (card) => card.where("titleText", "ILIKE", pattern)),
          ),
        ),
      ),
    );
  };

export const withCircleFileRow =
  ({ ctx, teamId }: CircleChatScope) =>
  <T extends Query<"fileUpload", LiveSchema>>(q: T) =>
    q
      .related("member", (member) => member.related("user").one())
      .related("comment", (comment) =>
        visibleComment(ctx)(comment)
          .related("streamEntry")
          .related("post", (post) => post.where("teamId", "=", teamId)),
      );
