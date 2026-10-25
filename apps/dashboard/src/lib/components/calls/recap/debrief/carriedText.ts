import type { RecapPerson } from "@reintersect/recap-svelte";
import { Array, Option, pipe } from "effect";

const OWNER_PREFIX = /^([^:\n]{1,80}):\s+(\S[\s\S]*)$/u;

const PROMISER_PREFIX = /^([^\n]{1,120}?) will (\p{Ll}[\s\S]*)$/u;

const NAME_LABEL =
  /^\p{Lu}[\p{L}\p{M}'’.-]*(?: \p{Lu}[\p{L}\p{M}'’.-]*){0,4}(?: \([^()\n]{1,80}\))?$/u;

const COMPANY_SUFFIX = / \([^()\n]{1,80}\)$/u;

const PROBABLE_MARK = / \(probably\)$/u;

const capitalized = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

const ownerName = (label: string) =>
  pipe(
    Option.some(label.trim()),
    Option.filter((name) => NAME_LABEL.test(name)),
    Option.map((name) => name.replace(COMPANY_SUFFIX, "")),
    Option.getOrNull,
  );

const withoutProbableMark = (label: string) => label.trim().replace(PROBABLE_MARK, "");

const ownerOf = (label: string) => {
  const owner = ownerName(withoutProbableMark(label));

  return { owner, probable: owner !== null && PROBABLE_MARK.test(label.trim()) };
};

export interface CarriedText {
  readonly text: string;
  readonly owner: string | null;
  readonly probable: boolean;
}

const colonForm = (text: string) =>
  Option.map(
    Option.fromNullable(OWNER_PREFIX.exec(text)),
    ([, label = "", deed = ""]): CarriedText => ({ text: deed.trim(), ...ownerOf(label) }),
  );

const promiserForm = (text: string) =>
  pipe(
    Option.fromNullable(PROMISER_PREFIX.exec(text)),
    Option.filter(([, label = ""]) => NAME_LABEL.test(withoutProbableMark(label))),
    Option.map(
      ([, label = "", deed = ""]): CarriedText => ({
        text: capitalized(deed.trim()),
        ...ownerOf(label),
      }),
    ),
  );

export const carriedText = (raw: string) => {
  const text = raw.trim();

  return pipe(
    colonForm(text),
    Option.orElse(() => promiserForm(text)),
    Option.getOrElse((): CarriedText => ({ text, owner: null, probable: false })),
  );
};

interface CarriedOwnerOptions {
  readonly owner: string | null;
  readonly counterpart: string | null;
  readonly people: readonly RecapPerson[];
}

const sameName = (a: string, b: string | null) => a.toLowerCase() === b?.toLowerCase();

export const carriedOwner = ({ owner, counterpart, people }: CarriedOwnerOptions) =>
  pipe(
    Option.fromNullable(owner),
    Option.filter((name) => !sameName(name, counterpart)),
    Option.map((name) =>
      Option.match(
        Array.findFirst(people, (person) => sameName(person.name, name)),
        {
          onNone: () => ({ id: `owner:${name}`, name, image: null, imageSrcset: undefined }),
          onSome: ({ id, memberId, image, imageSrcset, name: personName }) => ({
            id: memberId ?? id,
            name: personName,
            image,
            imageSrcset,
          }),
        },
      ),
    ),
    Option.getOrNull,
  );
