import * as freeEmailDomains from "@visulima/free-email-domains/domains" with { type: "json" };
import { Array, Option, pipe, String } from "effect";

const FREE_EMAIL_DOMAINS = new Set(
  (freeEmailDomains as unknown as { readonly default: readonly string[] }).default,
);

export const companyEmailDomain = (email: string) =>
  pipe(
    email,
    String.trim,
    String.toLowerCase,
    String.split("@"),
    Option.liftPredicate((parts) => parts.length === 2),
    Option.map(Array.lastNonEmpty),
    Option.filter((domain) => String.includes(".")(domain) && !FREE_EMAIL_DOMAINS.has(domain)),
  );
