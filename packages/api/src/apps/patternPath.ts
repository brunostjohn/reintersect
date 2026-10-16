import type {
  ReintersectAppPatternInvalidReason,
  ReintersectAppPatternIssue,
  ReintersectAppPatternSegment,
  ReintersectAppPatternTail,
} from "./types";
import { Array, Either, Option, pipe } from "effect";

export const REINTERSECT_APP_PATTERN_MAX_SEGMENTS = 16;

const SEARCH_MESSAGE =
  "Search patterns (?...) are not supported: references match scheme, host and path only";
const HASH_MESSAGE =
  "Hash patterns (#...) are not supported: references match scheme, host and path only";
const TRAILING_SLASH_GROUP = "{/}?";
const IDENTIFIER = /^[A-Za-z0-9_]+$/;
const LITERAL = /^(?:[A-Za-z0-9._~!$&',;=@-]|%[0-9A-Fa-f]{2})*$/;

type PathPart = ReintersectAppPatternSegment | ReintersectAppPatternTail;

export const patternIssue = (reason: ReintersectAppPatternInvalidReason, message: string) =>
  Either.left<ReintersectAppPatternIssue>({ reason, message });

const part = (value: PathPart) => Either.right<PathPart>(value);

const isSegment = (value: PathPart): value is ReintersectAppPatternSegment =>
  value.kind === "literal" || value.kind === "param";

const isTail = (value: PathPart): value is ReintersectAppPatternTail => !isSegment(value);

const classifyOptional = (name: string, isLast: boolean) => {
  if (!isLast) {
    return patternIssue(
      "optional-not-final",
      `Only the final path segment may be optional (":${name}?")`,
    );
  }
  if (!IDENTIFIER.test(name)) {
    return patternIssue(
      "param-name",
      `Parameter name "${name}" must use only letters, digits and _`,
    );
  }
  return part({ kind: "optionalParam", name });
};

const classifyParam = (segment: string, isLast: boolean) => {
  const name = segment.slice(1);

  if (name.includes("(")) {
    return patternIssue(
      "regex-group",
      `Custom regex groups are not supported in ":${name}": use a plain :param and validate it in resolve`,
    );
  }
  if (name.includes(":")) {
    return patternIssue(
      "multiple-params",
      `Segment "${segment}" has more than one :param: each path segment may hold at most one`,
    );
  }
  if (name.endsWith("?")) return classifyOptional(name.slice(0, -1), isLast);
  if (name.includes("?")) return patternIssue("search-or-hash", SEARCH_MESSAGE);
  if (name.includes("*")) {
    return patternIssue("param-wildcard", `Segment "${segment}" mixes a :param with "*"`);
  }
  if (!IDENTIFIER.test(name)) {
    return patternIssue(
      "param-name",
      `Parameter name "${name}" must use only letters, digits and _`,
    );
  }
  return part({ kind: "param", name });
};

const classifyLiteral = (segment: string, isLast: boolean) => {
  if (segment.includes("(")) {
    return patternIssue("regex-group", `Custom regex groups are not supported in "${segment}"`);
  }
  if (segment.includes("?")) return patternIssue("search-or-hash", SEARCH_MESSAGE);
  if (segment === "*" && isLast) return part({ kind: "wildcard" });
  if (segment === "*") {
    return patternIssue("wildcard-not-final", '"*" is only allowed as the final path segment');
  }
  if (segment.includes("*")) {
    return patternIssue(
      "wildcard-partial",
      `"*" must be a whole path segment (found "${segment}")`,
    );
  }
  if (segment.includes(":")) {
    return patternIssue(
      "param-partial",
      `Parameters must occupy a whole path segment (found "${segment}")`,
    );
  }
  if (segment.includes("{") || segment.includes("}")) {
    return patternIssue(
      "unsupported-group",
      `Groups are not supported in "${segment}": only a leading "{*.}?" host and a final "{/}?" are allowed`,
    );
  }
  if (!LITERAL.test(segment)) {
    return patternIssue(
      "literal-invalid",
      `Segment "${segment}" may only use letters, digits, percent escapes and - . _ ~ ! $ & ' , ; = @`,
    );
  }
  return part({ kind: "literal", value: segment });
};

const classifySegment = (segment: string, isLast: boolean) => {
  if (segment.includes("#")) return patternIssue("search-or-hash", HASH_MESSAGE);
  if (segment.startsWith(":")) return classifyParam(segment, isLast);
  return classifyLiteral(segment, isLast);
};

interface AssemblePathOptions {
  readonly path: string;
  readonly parts: ReadonlyArray<PathPart>;
  readonly trailingSlash: boolean;
}

const assemblePath = ({ path, parts, trailingSlash }: AssemblePathOptions) => {
  const segments = Array.filter(parts, isSegment);
  const tail = pipe(
    Array.last(parts),
    Option.filter(isTail),
    Option.getOrElse((): ReintersectAppPatternTail => ({ kind: "none" })),
  );
  const emptyIndex = Array.findFirstIndex(
    parts,
    (value, index) => value.kind === "literal" && value.value === "" && index < parts.length - 1,
  );

  if (Option.isSome(emptyIndex)) {
    return patternIssue(
      "empty-segment",
      `Path "${path}" has an empty segment: remove the doubled "/"`,
    );
  }
  if (trailingSlash && tail.kind === "wildcard") {
    return patternIssue(
      "unsupported-group",
      'A trailing "*" already matches "/", so it cannot be followed by "{/}?"',
    );
  }
  return Either.right({ segments, tail, trailingSlash });
};

export const parsePatternPath = (path: string) => {
  const trailingSlash = path.endsWith(TRAILING_SLASH_GROUP);
  const body = trailingSlash ? path.slice(0, -TRAILING_SLASH_GROUP.length) : path;
  const rawSegments = body.slice(1).split("/");

  if (rawSegments.length > REINTERSECT_APP_PATTERN_MAX_SEGMENTS) {
    return patternIssue(
      "too-many-segments",
      `Reference patterns may have at most ${REINTERSECT_APP_PATTERN_MAX_SEGMENTS} path segments (found ${rawSegments.length})`,
    );
  }
  return pipe(
    Either.all(
      Array.map(rawSegments, (segment, index) =>
        classifySegment(segment, index === rawSegments.length - 1),
      ),
    ),
    Either.flatMap((parts) => assemblePath({ path, parts, trailingSlash })),
  );
};
