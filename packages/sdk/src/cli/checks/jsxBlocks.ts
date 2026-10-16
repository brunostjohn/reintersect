import type { TextSpan } from "./findings";
import type { ScannedSource } from "./scan";
import type { CheckInput, SourceFile } from "./types";
import { Array, HashSet, Option, pipe } from "effect";
import { errorFinding, infoFinding, locate } from "./findings";
import { closingIndex, matchesOf, scanSource } from "./scan";

interface DeclaredBlock {
  readonly name: string;
  readonly type: Option.Option<string>;
  readonly scanned: ScannedSource;
  readonly span: TextSpan;
}

const BLOCK_DECLARATION = /\b(?:const|let|var)\s+([A-Z][\w$]*)\s*=\s*defineBlock\s*\(/gu;

const TYPE_PROPERTY = /\btype\s*:\s*(["'`])([a-z0-9-]{1,48})\1/gu;

const JSX_EXTENSIONS = [".tsx", ".jsx"];

const TEST_SOURCE = /(?:^|[\\/])__tests__[\\/]|\.(?:test|spec)\.[cm]?[jt]sx?$/u;

const blockType = (scanned: ScannedSource, opener: number) =>
  Option.flatMap(closingIndex(scanned, opener), (closing) =>
    pipe(
      matchesOf(TYPE_PROPERTY, scanned.source.text.slice(opener + 1, closing)),
      Array.findFirst(
        ({ index }) => scanned.depths[opener + 1 + index] === (scanned.depths[opener] ?? 0) + 2,
      ),
      Option.flatMap(([, , type]) => Option.fromNullable(type)),
    ),
  );

const declarationsIn = (scanned: ScannedSource) =>
  Array.filterMap(matchesOf(BLOCK_DECLARATION, scanned.masked), (match) =>
    Option.map(Option.fromNullable(match[1]), (name): DeclaredBlock => {
      const opener = match.index + match[0].length - 1;

      return {
        name,
        type: blockType(scanned, opener),
        scanned,
        span: { start: match.index, end: match.index + match[0].length },
      };
    }),
  );

interface Registration {
  readonly registered: HashSet.HashSet<string>;
  readonly scanned: ReadonlyArray<ScannedSource>;
}

const isAdded = (block: DeclaredBlock, { registered, scanned }: Registration) =>
  Option.match(block.type, {
    onSome: (type) => HashSet.has(registered, type),
    onNone: () =>
      Array.some(scanned, ({ masked }) =>
        new RegExp(`\\.addBlock\\(\\s*${block.name.replaceAll("$", "\\$")}\\b`, "u").test(masked),
      ),
  });

const isJsxSource = ({ path }: SourceFile) =>
  Array.some(JSX_EXTENSIONS, (extension) => path.endsWith(extension));

const usagesOf = (block: DeclaredBlock, scanned: ReadonlyArray<ScannedSource>) =>
  pipe(
    scanned,
    Array.filter(({ source }) => isJsxSource(source)),
    Array.flatMap((file) =>
      Array.map(
        matchesOf(
          new RegExp(`<\\s*${block.name.replaceAll("$", "\\$")}(?=[\\s/>])`, "gu"),
          file.masked,
        ),
        ({ 0: text, index }) => locate(file.source, { start: index, end: index + text.length }),
      ),
    ),
  );

const typeLabel = (block: DeclaredBlock) =>
  Option.match(block.type, { onNone: () => "a block", onSome: (type) => `the block "${type}"` });

const blockFindings = (block: DeclaredBlock, scanned: ReadonlyArray<ScannedSource>) => {
  const usages = usagesOf(block, scanned);

  return Array.isNonEmptyReadonlyArray(usages)
    ? Array.map(usages, (location) =>
        errorFinding({
          code: "jsx-block-unregistered",
          message: `<${block.name}> renders ${typeLabel(block)}, which the app doesn't add. Reintersect rejects messages that contain it.`,
          hint: `Add .addBlock(${block.name}) where you create the app.`,
          ...location,
        }),
      )
    : [
        infoFinding({
          code: "block-not-added",
          message: `${block.name} is defined but never added to the app.`,
          hint: `Add .addBlock(${block.name}) when it's ready.`,
          ...locate(block.scanned.source, block.span),
        }),
      ];
};

export const jsxBlockFindings = ({ app, sources }: CheckInput) => {
  const scanned = pipe(
    sources,
    Array.filter(
      (source) =>
        !TEST_SOURCE.test(source.path) &&
        (source.text.includes("defineBlock") || isJsxSource(source)),
    ),
    Array.map(scanSource),
  );
  const registered = HashSet.fromIterable([
    ...Array.map(app.spec.blocks, ({ type }) => type),
    ...Array.filterMap(app.spec.references, ({ block }) =>
      Option.map(Option.fromNullable(block), ({ type }) => type),
    ),
  ]);

  return pipe(
    Array.flatMap(scanned, declarationsIn),
    Array.filter((block) => !isAdded(block, { registered, scanned })),
    Array.flatMap((block) => blockFindings(block, scanned)),
  );
};
