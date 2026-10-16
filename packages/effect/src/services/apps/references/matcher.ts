import type { ReintersectAppPatternHost } from "@reintersect/api/apps";
import type {
  ReferenceInstall,
  ReferenceKindScope,
  ReferenceMatch,
  ReferencePatternEntry,
} from "./types";
import {
  compareReferencePatternSpecificity,
  compileReferencePattern,
  matchReferencePattern,
  publicSuffixList,
  REINTERSECT_APP_URL_MAX_LENGTH,
} from "@reintersect/api/apps";
import { Array, Either, Option, Order, pipe } from "effect";

const ENTRY_ORDER = Order.combine(
  Order.mapInput(
    compareReferencePatternSpecificity,
    (entry: ReferencePatternEntry) => entry.compiled,
  ),
  Order.mapInput(Order.number, (entry: ReferencePatternEntry) => entry.precedence),
);

const hostName = (host: ReintersectAppPatternHost) =>
  host.kind === "exact" ? host.name : host.suffix;

const coversHost = (domain: string, host: string) => host === domain || host.endsWith(`.${domain}`);

const verificationExempt = ({ app, kind, organizationId }: ReferenceInstall) =>
  organizationId === app.organizationId && (app.distribution === "Private" || kind === "DevMember");

const referencePatternLive = (install: ReferenceInstall, host: ReintersectAppPatternHost) =>
  verificationExempt(install) ||
  Array.some(install.verifiedDomains, (domain) => coversHost(domain, hostName(host)));

export const referencePatternIndex = (installs: ReadonlyArray<ReferenceInstall>) =>
  pipe(
    installs,
    Array.flatMap((install, precedence) =>
      Array.flatMap(install.references, ({ kind, patterns }) =>
        Array.filterMap(patterns, ({ id, pattern }) =>
          pipe(
            Either.getRight(compileReferencePattern(pattern, { publicSuffixes: publicSuffixList })),
            Option.filter(({ host }) => referencePatternLive(install, host)),
            Option.map(
              (compiled): ReferencePatternEntry => ({
                appId: install.appId,
                installId: install.installId,
                installKind: install.kind,
                kind,
                patternId: id,
                compiled,
                precedence,
              }),
            ),
          ),
        ),
      ),
    ),
    Array.sort(ENTRY_ORDER),
  );

export const matchReferenceUrl = (index: ReadonlyArray<ReferencePatternEntry>, url: string) =>
  pipe(
    Option.liftPredicate(url, (value) => value.length <= REINTERSECT_APP_URL_MAX_LENGTH),
    Option.flatMap((bounded) =>
      Array.findFirst(index, (entry) =>
        Option.map(
          matchReferencePattern(entry.compiled, bounded),
          (params): ReferenceMatch => ({ entry, url: bounded, params }),
        ),
      ),
    ),
  );

export const entriesOfKind = (
  index: ReadonlyArray<ReferencePatternEntry>,
  { appId, kind }: ReferenceKindScope,
) => Array.filter(index, (entry) => entry.appId === appId && entry.kind === kind);

interface ClaimedUrlOptions {
  readonly entries: ReadonlyArray<ReferencePatternEntry>;
  readonly fallback: string;
  readonly url: string;
}

export const claimedUrl = ({ entries, fallback, url }: ClaimedUrlOptions) =>
  Option.match(matchReferenceUrl(entries, url), { onNone: () => fallback, onSome: () => url });
