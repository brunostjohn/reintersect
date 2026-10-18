import type { ReintersectAppCompiledPattern } from "@reintersect/api/apps";
import type { AppSpec } from "#app/specTypes";
import type { CheckFinding } from "./types";
import {
  compareReferencePatternSpecificity,
  compileReferencePattern,
  matchReferencePattern,
  publicSuffixList,
  reintersectAppEgressHostOf,
} from "@reintersect/api/apps";
import { Array, Either, Match, Option, pipe, Record } from "effect";
import { errorFinding, infoFinding, warningFinding } from "./findings";

const PLACEHOLDER_DOMAINS = [
  "example.com",
  "example.net",
  "example.org",
  "example",
  "test",
  "invalid",
  "localhost",
];

interface CompiledPattern {
  readonly kind: string;
  readonly id: string;
  readonly compiled: ReintersectAppCompiledPattern;
}

const hostOf = ({ host }: ReintersectAppCompiledPattern) =>
  Match.value(host).pipe(
    Match.discriminatorsExhaustive("kind")({
      exact: ({ name }) => name,
      subdomains: ({ suffix }) => suffix,
      optionalSubdomains: ({ suffix }) => suffix,
    }),
  );

const sampleUrl = (pattern: ReintersectAppCompiledPattern) => {
  const host = Match.value(pattern.host).pipe(
    Match.discriminatorsExhaustive("kind")({
      exact: ({ name }) => name,
      subdomains: ({ suffix }) => `sample.${suffix}`,
      optionalSubdomains: ({ suffix }) => suffix,
    }),
  );
  const segments = Array.map(pattern.segments, (segment) =>
    segment.kind === "literal" ? segment.value : "sample",
  );
  const tail = Match.value(pattern.tail).pipe(
    Match.discriminatorsExhaustive("kind")({
      none: (): ReadonlyArray<string> => [],
      optionalParam: () => ["sample"],
      wildcard: () => ["sample", "rest"],
    }),
  );

  return `https://${host}/${Array.join([...segments, ...tail], "/")}`;
};

const compileAll = (spec: AppSpec) =>
  Array.flatMap(spec.references, ({ kind, patterns }) =>
    Array.map(Record.toEntries(patterns), ([id, source]) =>
      Either.map(
        compileReferencePattern(source, { publicSuffixes: publicSuffixList }),
        (compiled): CompiledPattern => ({ kind, id, compiled }),
      ).pipe(
        Either.mapLeft((error) =>
          errorFinding({
            code: "pattern-invalid",
            message: `Pattern "${id}" of reference "${kind}" is invalid: ${error.message}`,
            hint: "Fix the pattern so Reintersect can recognize these links.",
          }),
        ),
      ),
    ),
  );

const overlapFinding = (left: CompiledPattern, right: CompiledPattern) =>
  pipe(
    Option.firstSomeOf([
      Option.as(
        matchReferencePattern(right.compiled, sampleUrl(left.compiled)),
        sampleUrl(left.compiled),
      ),
      Option.as(
        matchReferencePattern(left.compiled, sampleUrl(right.compiled)),
        sampleUrl(right.compiled),
      ),
    ]),
    Option.flatMap((url) => {
      const order = compareReferencePatternSpecificity(left.compiled, right.compiled);
      const label = `${url} matches pattern "${left.id}" of "${left.kind}" and pattern "${right.id}" of "${right.kind}"`;

      if (order === 0) {
        return Option.some(
          errorFinding({
            code: "pattern-overlap",
            message: `${label}, and neither is more specific.`,
            hint: "Make one pattern more specific, or merge them, so each link has one owner.",
          }),
        );
      }
      const [winner, loser] = order < 0 ? [left.id, right.id] : [right.id, left.id];

      return Option.liftPredicate(
        warningFinding({
          code: "pattern-overlap",
          message: `${label}. Reintersect uses the more specific "${winner}".`,
          hint: `If "${loser}" should own these links, narrow "${winner}".`,
        }),
        () => left.kind !== right.kind,
      );
    }),
  );

const overlapFindings = (compiled: ReadonlyArray<CompiledPattern>) =>
  Array.flatMap(compiled, (left, index) =>
    Array.filterMap(compiled.slice(index + 1), (right) => overlapFinding(left, right)),
  );

const isWithin = (host: string, domains: ReadonlyArray<string>) =>
  Array.some(domains, (domain) => host === domain || host.endsWith(`.${domain}`));

const ownershipFinding = ({ compiled: pattern, id, kind }: CompiledPattern) => {
  const host = hostOf(pattern);

  return isWithin(host.toLowerCase(), PLACEHOLDER_DOMAINS)
    ? infoFinding({
        code: "pattern-host-placeholder",
        message: `Pattern "${id}" of reference "${kind}" matches ${host}, a placeholder host. Replace it with your service's host before you deploy.`,
        hint: "Claim that host in domains too, so the pattern works in apps shared by link.",
      })
    : warningFinding({
        code: "pattern-host-unclaimed",
        message: `Pattern "${id}" of reference "${kind}" matches ${host}, which isn't one of your app's domains.`,
        hint: "Reintersect turns patterns on for apps shared by link only after the domain is claimed in domains and verified.",
      });
};

const ownershipFindings = (
  compiled: ReadonlyArray<CompiledPattern>,
  domains: ReadonlyArray<string>,
) =>
  pipe(
    compiled,
    Array.filter(({ compiled: pattern }) => !isWithin(hostOf(pattern), domains)),
    Array.dedupeWith((left, right) => hostOf(left.compiled) === hostOf(right.compiled)),
    Array.map(ownershipFinding),
  );

const suffixFindings = (spec: AppSpec): ReadonlyArray<CheckFinding> => [
  ...Array.filterMap(Array.map(spec.options.egress, reintersectAppEgressHostOf), (host) =>
    Option.liftPredicate(
      errorFinding({
        code: "egress-public-suffix",
        message: `The outbound host "${host}" spans the public suffix "${host.slice(2)}", so it would reach sites you don't own.`,
        hint: `Use a registrable domain such as "*.example.${host.slice(2)}".`,
      }),
      () => host.startsWith("*.") && publicSuffixList.isPublicSuffix(host.slice(2)),
    ),
  ),
  ...Array.filterMap(spec.options.domains, (domain) =>
    Option.liftPredicate(
      errorFinding({
        code: "domain-public-suffix",
        message: `The domain "${domain}" is a public suffix, so it can't be claimed.`,
        hint: "Claim a domain you own under it instead.",
      }),
      () => publicSuffixList.isPublicSuffix(domain),
    ),
  ),
];

const searchFindings = (spec: AppSpec) =>
  Array.filterMap(spec.references, ({ kind, patterns, search }) =>
    Option.liftPredicate(
      errorFinding({
        code: "reference-search-unmatched",
        message: `Reference "${kind}" can be searched but has no patterns, so links picked from search never resolve.`,
        hint: "Add a pattern that matches the URLs your search returns.",
      }),
      () => search !== undefined && Record.isEmptyRecord(patterns),
    ),
  );

export const patternFindings = (spec: AppSpec) => {
  const results = compileAll(spec);
  const compiled = Array.getRights(results);

  return [
    ...Array.getLefts(results),
    ...suffixFindings(spec),
    ...overlapFindings(compiled),
    ...ownershipFindings(compiled, spec.options.domains),
    ...searchFindings(spec),
  ];
};
