import type { ReintersectAppPublicSuffixList } from "./types";
import { Array, GlobalValue, HashSet, Option, String } from "effect";
import { REINTERSECT_APP_PUBLIC_SUFFIX_RULES } from "./publicSuffixRules.generated";

export const REINTERSECT_APP_FALLBACK_PUBLIC_SUFFIXES = [
  "ac.uk",
  "co.jp",
  "co.uk",
  "com.au",
  "com.br",
  "gov.uk",
  "org.uk",
  "amplifyapp.com",
  "appspot.com",
  "azurewebsites.net",
  "blogspot.com",
  "cloudfront.net",
  "deno.dev",
  "firebaseapp.com",
  "fly.dev",
  "github.io",
  "gitlab.io",
  "herokuapp.com",
  "netlify.app",
  "ngrok-free.app",
  "ngrok.io",
  "onrender.com",
  "pages.dev",
  "r2.dev",
  "s3.amazonaws.com",
  "trycloudflare.com",
  "up.railway.app",
  "vercel.app",
  "web.app",
  "workers.dev",
] as const;

const WILDCARD_MARKER = "*.";

const EXCEPTION_MARKER = "!";

const fallbackSuffixes = HashSet.fromIterable<string>(REINTERSECT_APP_FALLBACK_PUBLIC_SUFFIXES);

export const fallbackPublicSuffixList: ReintersectAppPublicSuffixList = {
  isPublicSuffix: (domain) => !domain.includes(".") || HashSet.has(fallbackSuffixes, domain),
};

const rulesMarked = (rules: ReadonlyArray<string>, marker: string) =>
  HashSet.fromIterable(
    Array.filterMap(rules, (rule) =>
      Option.liftPredicate(rule.slice(marker.length), () => rule.startsWith(marker)),
    ),
  );

const snapshotRules = () =>
  GlobalValue.globalValue("reintersect/apps/publicSuffixRules", () => {
    const rules = Array.filter(REINTERSECT_APP_PUBLIC_SUFFIX_RULES.split("\n"), String.isNonEmpty);

    return {
      exact: HashSet.fromIterable(
        Array.filter(
          rules,
          (rule) => !(rule.startsWith(WILDCARD_MARKER) || rule.startsWith(EXCEPTION_MARKER)),
        ),
      ),
      wildcards: rulesMarked(rules, WILDCARD_MARKER),
      exceptions: rulesMarked(rules, EXCEPTION_MARKER),
    };
  });

export const publicSuffixList: ReintersectAppPublicSuffixList = {
  isPublicSuffix: (domain) => {
    const name = domain.toLowerCase();
    const { exact, wildcards, exceptions } = snapshotRules();

    return (
      !name.includes(".") ||
      (!HashSet.has(exceptions, name) &&
        (HashSet.has(exact, name) || HashSet.has(wildcards, name.slice(name.indexOf(".") + 1))))
    );
  },
};
