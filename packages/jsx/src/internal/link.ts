import type { ReintersectDocumentMark } from "#internal/types";
import { Array, pipe } from "effect";

const FIRST_PRINTABLE_CHARACTER_CODE = 32;
const DELETE_CHARACTER_CODE = 127;

const hasControlCharacter = (value: string) =>
  pipe(
    value,
    Array.fromIterable,
    Array.some((character) => {
      const code = character.charCodeAt(0);
      return code < FIRST_PRINTABLE_CHARACTER_CODE || code === DELETE_CHARACTER_CODE;
    }),
  );

export const unsafeHrefReason = (href: string) => {
  const normalizedHref = href.trim();

  if (hasControlCharacter(normalizedHref)) return "control-character" as const;
  if (normalizedHref.startsWith("//")) return "protocol-relative" as const;
  if (normalizedHref.includes("\\")) return "backslash" as const;

  const protocol = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(normalizedHref)?.[1]?.toLowerCase();
  return protocol !== undefined &&
    !pipe(["http", "https", "mailto", "tel"], Array.contains(protocol))
    ? ("unsupported-protocol" as const)
    : undefined;
};

export const makeLinkMark = (href: string, title: string | null = null) =>
  ({
    attrs: { class: null, href, rel: "noopener noreferrer nofollow", target: "_blank", title },
    type: "link",
  }) satisfies ReintersectDocumentMark;
