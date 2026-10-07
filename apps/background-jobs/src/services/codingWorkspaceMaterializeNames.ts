import { Array, HashSet, pipe } from "effect";

export const ATTACHMENTS_FOLDER = "/reintersect/attachments";
export const REFERENCES_FOLDER = "/reintersect/references";
export const OUTPUT_FOLDER = "/reintersect/out";
export const MANIFEST_NAME = "manifest.json";
export const STATE_NAME = ".materialized.json";
export const THUMBNAIL_SUFFIX = ".thumbnail.jpg";

const RESERVED_NAMES = [MANIFEST_NAME, STATE_NAME];

export interface NameableFile {
  readonly id: string;
  readonly fileName: string;
}

export const materializedName = (fileName: string) =>
  fileName
    .normalize("NFKC")
    .replaceAll(/\p{Cc}/gu, "")
    .replaceAll(/[/\\]/g, "_")
    .replace(/^[.\s]+/, "")
    .trim()
    .slice(0, 180) || "file";

const withIdSuffix = (name: string, id: string) => {
  const dot = name.lastIndexOf(".");
  const suffix = `-${id.slice(0, 6)}`;

  if (dot <= 0) return `${name}${suffix}`;

  return `${name.slice(0, dot)}${suffix}${name.slice(dot)}`;
};

const occupied = (name: string) => [name, `${name}.txt`, `${name}${THUMBNAIL_SUFFIX}`];

export const assignMaterializedNames = <File extends NameableFile>(
  files: ReadonlyArray<File>,
  existingNames: ReadonlyArray<string>,
) =>
  Array.reduce(
    files,
    {
      taken: HashSet.fromIterable([...RESERVED_NAMES, ...Array.flatMap(existingNames, occupied)]),
      named: Array.empty<File & { readonly name: string }>(),
    },
    ({ taken, named }, file) => {
      const base = materializedName(file.fileName);
      const free = !Array.some(occupied(base), (candidate) => HashSet.has(taken, candidate));
      const name = free ? base : withIdSuffix(base, file.id);

      return {
        taken: pipe(taken, HashSet.union(HashSet.fromIterable(occupied(name)))),
        named: Array.append(named, { ...file, name }),
      };
    },
  ).named;
