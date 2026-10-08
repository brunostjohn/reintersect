import * as freeEmailDomains from "@visulima/free-email-domains/domains" with { type: "json" };
import { Array, Option, pipe, String } from "effect";

export const PUBLIC_EMAIL_DOMAINS: ReadonlySet<string> = new Set(
  (freeEmailDomains as unknown as { readonly default: readonly string[] }).default,
);

const MAX_DOMAIN_LENGTH = 253;

const FORBIDDEN_CHARACTERS = ["/", ":", "@"] as const;

const FORBIDDEN_EDGES = [".", "-"] as const;

const WHITESPACE = /\s/u;

const hasForbiddenCharacter = (domain: string) =>
  WHITESPACE.test(domain) ||
  Array.some(FORBIDDEN_CHARACTERS, (character) => String.includes(character)(domain));

const hasForbiddenEdge = (domain: string) =>
  Array.some(
    FORBIDDEN_EDGES,
    (edge) => String.startsWith(edge)(domain) || String.endsWith(edge)(domain),
  );

const isDomainShaped = (domain: string) =>
  String.isNonEmpty(domain) &&
  domain.length <= MAX_DOMAIN_LENGTH &&
  String.includes(".")(domain) &&
  !hasForbiddenCharacter(domain) &&
  !hasForbiddenEdge(domain);

export const normalizeEmailDomain = (input: string) =>
  pipe(
    input,
    String.trim,
    String.toLowerCase,
    String.split("@"),
    Array.lastNonEmpty,
    Option.liftPredicate(isDomainShaped),
  );

export const isPublicEmailDomain = (domain: string) => PUBLIC_EMAIL_DOMAINS.has(domain);

export const usesPublicEmailDomain = (email: string) =>
  Option.exists(normalizeEmailDomain(email), isPublicEmailDomain);
