import type { CatalogFile, Category, Finding } from "#audit/types";
import { Array, Either, Option, pipe, Record, Schema } from "effect";
import { icuIssues } from "#audit/icu";
import { lineStartsOf, locate } from "#audit/positions";

interface Entry {
  readonly path: string;
  readonly key: string;
  readonly value: string;
  readonly line: number;
}

const KEY_PATTERN = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

const MessagesJson = Schema.parseJson(Schema.Record({ key: Schema.String, value: Schema.String }));

interface FindingOptions {
  readonly path: string;
  readonly line: number;
  readonly text: string;
  readonly context: string;
  readonly category?: Category;
}

const finding = (options: FindingOptions): Finding => ({
  file: options.path,
  line: options.line,
  column: 1,
  text: options.text,
  category: options.category ?? "catalog",
  context: options.context,
  ignored: false,
});

export const prefixOf = (path: string) =>
  `${(path.split("/").at(-1) ?? "").replace(/\.json$/, "").replaceAll("-", "_")}_`;

const entriesOf = (file: CatalogFile) =>
  Either.map(Schema.decodeUnknownEither(MessagesJson)(file.content), (messages) => {
    const lineStarts = lineStartsOf(file.content);

    return Object.entries(messages).map(([key, value]) => ({
      path: file.path,
      key,
      value,
      line: locate(lineStarts, Math.max(0, file.content.indexOf(`"${key}"`))).line,
    }));
  });

const entryFindings = (entry: Entry, references: ReadonlySet<string> | undefined) => {
  const at = (context: string) => finding({ ...entry, text: entry.key, context });
  const prefix = prefixOf(entry.path);

  return [
    ...(KEY_PATTERN.test(entry.key) ? [] : [at("key is not snake_case")]),
    ...(entry.key.startsWith(prefix) ? [] : [at(`key must start with ${prefix}`)]),
    ...icuIssues(entry.value).map(at),
    ...(references === undefined || references.has(entry.key)
      ? []
      : [at("key is never referenced")]),
  ];
};

const repeats = <A>(
  entries: ReadonlyArray<A>,
  group: (entry: A) => string,
  report: (entry: A, first: A) => Finding | undefined,
) =>
  pipe(
    Array.groupBy(entries, group),
    Record.values,
    Array.flatMap(([first, ...rest]) =>
      Array.filterMap(rest, (entry) => Option.fromNullable(report(entry, first))),
    ),
  );

export interface CatalogOptions {
  readonly settingsPath: string;
  readonly listed: ReadonlyArray<string>;
  readonly files: ReadonlyArray<CatalogFile>;
  readonly references: ReadonlySet<string> | undefined;
}

export const validateCatalog = (options: CatalogOptions): ReadonlyArray<Finding> => {
  const present = new Set(options.files.map((file) => file.path));
  const parsed = options.files.map((file) => ({ file, decoded: entriesOf(file) }));
  const entries = parsed.flatMap(({ decoded }) => Either.getOrElse(decoded, () => []));

  return [
    ...options.listed
      .filter((path) => !present.has(path))
      .map((path) =>
        finding({
          path: options.settingsPath,
          line: 1,
          text: path,
          context: "listed file is missing",
        }),
      ),
    ...repeats(
      options.listed,
      (path) => path,
      (path) =>
        finding({
          path: options.settingsPath,
          line: 1,
          text: path,
          context: "file is listed twice",
        }),
    ),
    ...options.files
      .filter((file) => !options.listed.includes(file.path))
      .map((file) =>
        finding({
          path: file.path,
          line: 1,
          text: file.path,
          context: "file is not in pathPattern",
        }),
      ),
    ...parsed
      .filter(({ decoded }) => Either.isLeft(decoded))
      .map(({ file }) =>
        finding({ path: file.path, line: 1, text: file.path, context: "not a flat string map" }),
      ),
    ...entries.flatMap((entry) => entryFindings(entry, options.references)),
    ...repeats(
      entries,
      (entry) => entry.key,
      (entry, first) =>
        finding({ ...entry, text: entry.key, context: `duplicate key, also in ${first.path}` }),
    ),
    ...repeats(
      entries.filter((entry) => entry.value.trim() !== ""),
      (entry) => entry.value,
      (entry, first) =>
        entry.path === first.path
          ? undefined
          : finding({
              ...entry,
              text: entry.value,
              context: `same value as ${first.key}`,
              category: "warning",
            }),
    ),
  ];
};
