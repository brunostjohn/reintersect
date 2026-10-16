import type {
  ReintersectAppCompiledPattern,
  ReintersectAppPatternHost,
  ReintersectAppPublicSuffixList,
} from "./types";
import { Array, Either, Option, pipe } from "effect";
import { makeReintersectApiErrorPath } from "#errors/common";
import { ReintersectAppPatternInvalidError } from "./deployErrors";
import { parsePatternPath, patternIssue } from "./patternPath";
import { REINTERSECT_APP_DOMAIN_PATTERN, REINTERSECT_APP_URL_MAX_LENGTH } from "./primitives";

export const REINTERSECT_APP_PATTERN_MAX_GROUPS = 8;
export const REINTERSECT_APP_MAX_PATTERNS = 50;

const SEARCH_OR_HASH_MESSAGE =
  "Search (?) and hash (#) patterns are not supported: references match scheme, host and path only";
const OPTIONAL_SUBDOMAINS = "{*.}?";
const SUBDOMAINS = "*.";
const LABELS = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const domainHost = (authority: string) => {
  const name = authority.toLowerCase();

  if (name.length > 253 || !REINTERSECT_APP_DOMAIN_PATTERN.test(name)) {
    return patternIssue(
      "host-invalid",
      `Host "${authority}" must be a domain name such as "example.com"`,
    );
  }
  return Either.right(name);
};

interface WildcardHostOptions {
  readonly authority: string;
  readonly prefix: typeof OPTIONAL_SUBDOMAINS | typeof SUBDOMAINS;
  readonly publicSuffixes: ReintersectAppPublicSuffixList;
}

const wildcardHost = ({ authority, prefix, publicSuffixes }: WildcardHostOptions) => {
  const suffix = authority.slice(prefix.length);
  const name = suffix.toLowerCase();

  if (suffix.includes("*")) {
    return patternIssue(
      "host-wildcard",
      `Host "${authority}" may contain only one leading "*." wildcard`,
    );
  }
  if (LABELS.test(name) && publicSuffixes.isPublicSuffix(name)) {
    return patternIssue(
      "public-suffix-wildcard",
      `Wildcard "${prefix}${name}" spans a public suffix: use a registrable domain such as "${prefix}example.${name}"`,
    );
  }
  return Either.map(
    domainHost(suffix),
    (domain): ReintersectAppPatternHost =>
      prefix === SUBDOMAINS
        ? { kind: "subdomains", suffix: domain }
        : { kind: "optionalSubdomains", suffix: domain },
  );
};

const parsePatternHost = (authority: string, publicSuffixes: ReintersectAppPublicSuffixList) => {
  if (authority.includes("@")) {
    return patternIssue("credentials", "Reference patterns cannot include a username or password");
  }
  if (/[?#]/.test(authority.replace(OPTIONAL_SUBDOMAINS, ""))) {
    return patternIssue("search-or-hash", SEARCH_OR_HASH_MESSAGE);
  }
  if (authority.includes(":")) {
    return patternIssue(
      "host-port",
      `Host "${authority}" has a port or :param; hosts must be literal or a leading "*." wildcard`,
    );
  }
  if (authority.startsWith(OPTIONAL_SUBDOMAINS)) {
    return wildcardHost({ authority, prefix: OPTIONAL_SUBDOMAINS, publicSuffixes });
  }
  if (authority.startsWith(SUBDOMAINS)) {
    return wildcardHost({ authority, prefix: SUBDOMAINS, publicSuffixes });
  }
  if (authority.includes("*")) {
    return patternIssue(
      "host-wildcard",
      `Host "${authority}" may only use a leading "*." wildcard label`,
    );
  }
  return Either.map(
    domainHost(authority),
    (name): ReintersectAppPatternHost => ({
      kind: "exact",
      name,
    }),
  );
};

const checkGroups = (pattern: ReintersectAppCompiledPattern) => {
  const names = [
    ...Array.filterMap(pattern.segments, (segment) =>
      segment.kind === "param" ? Option.some(segment.name) : Option.none(),
    ),
    ...(pattern.tail.kind === "optionalParam" ? [pattern.tail.name] : []),
    ...(pattern.tail.kind === "wildcard" ? ["rest"] : []),
  ];
  const groups = names.length + (pattern.host.kind === "exact" ? 0 : 1);
  const duplicate = Array.findFirst(names, (name, index) => names.indexOf(name) !== index);

  if (groups > REINTERSECT_APP_PATTERN_MAX_GROUPS) {
    return patternIssue(
      "too-many-groups",
      `Reference patterns may use at most ${REINTERSECT_APP_PATTERN_MAX_GROUPS} parameters and wildcards (found ${groups})`,
    );
  }
  if (Option.isSome(duplicate)) {
    return patternIssue(
      "duplicate-param",
      `Parameter "${duplicate.value}" is used more than once: names must be unique, and a trailing "*" is named "rest"`,
    );
  }
  return Either.right(pattern);
};

const parsePattern = (source: string, publicSuffixes: ReintersectAppPublicSuffixList) => {
  const schemeEnd = source.indexOf("://");

  if (source.length > REINTERSECT_APP_URL_MAX_LENGTH) {
    return patternIssue(
      "too-long",
      `Reference patterns may be at most ${REINTERSECT_APP_URL_MAX_LENGTH} characters long`,
    );
  }
  if (schemeEnd === -1) {
    return patternIssue("not-absolute", "Reference patterns must be absolute https:// URLs");
  }

  const scheme = source.slice(0, schemeEnd);
  const rest = source.slice(schemeEnd + 3);
  const pathStart = rest.indexOf("/");

  if (scheme !== "https") {
    return patternIssue(
      "insecure-scheme",
      `Reference patterns must use https:// (found "${scheme}://")`,
    );
  }
  return pipe(
    Either.all({
      host: parsePatternHost(pathStart === -1 ? rest : rest.slice(0, pathStart), publicSuffixes),
      path: parsePatternPath(pathStart === -1 ? "/" : rest.slice(pathStart)),
    }),
    Either.flatMap(({ host, path }) => checkGroups({ source, host, ...path })),
  );
};

export interface CompileReferencePatternOptions {
  readonly publicSuffixes: ReintersectAppPublicSuffixList;
  readonly path?: ReadonlyArray<string | number>;
}

export const compileReferencePattern = (pattern: string, options: CompileReferencePatternOptions) =>
  Either.mapLeft(
    parsePattern(pattern, options.publicSuffixes),
    (issue) =>
      new ReintersectAppPatternInvalidError({
        ...issue,
        pattern,
        path: makeReintersectApiErrorPath(options.path),
      }),
  );
