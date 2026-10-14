import { Match, Option, pipe } from "effect";

export type ReferenceKind = "anchor" | "related" | "weak";

const URL_PARTS = /^https?:\/\/([^/?#\s]+)(\/[^?#\s]*)?(\?[^#\s]*)?/i;

const REINTERSECT_HOST = /(^|\.)reintersect\.[a-z]+$/i;

const GITHUB_ITEM = /^(?:pr|pull|issue|issues):\d+$/;

const LINEAR_ISSUE = /^[A-Z][A-Z0-9]*-\d+$/;

const urlKind = (url: string): ReferenceKind =>
  pipe(
    Option.fromNullable(URL_PARTS.exec(url)),
    Option.match({
      onNone: () => "weak" as const,
      onSome: ([, host = "", path = "", query = ""]) => {
        if (REINTERSECT_HOST.test(host)) return "related" as const;

        return path.replace(/\/+$/, "") === "" && query === "" ? "weak" : "anchor";
      },
    }),
  );

export const referenceKind = (key: string): ReferenceKind => {
  const separator = key.indexOf(":");
  const provider = separator === -1 ? key : key.slice(0, separator);
  const rest = separator === -1 ? "" : key.slice(separator + 1);

  return Match.value(provider).pipe(
    Match.when("reintersect", () => "related" as const),
    Match.when("url", () => urlKind(rest)),
    Match.when("github", () => (GITHUB_ITEM.test(rest) ? "anchor" : "weak")),
    Match.when("linear", () => (LINEAR_ISSUE.test(rest) ? "anchor" : "weak")),
    Match.orElse(() => "weak" as const),
  );
};

export const isAnchorReference = (key: string) => referenceKind(key) === "anchor";

export const isRelatedReference = (key: string) => referenceKind(key) === "related";
