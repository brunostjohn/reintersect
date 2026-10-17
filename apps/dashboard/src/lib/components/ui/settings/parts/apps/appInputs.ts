const SLUG_MAX_LENGTH = 32;

const SLUG_PATTERN = /^(?!xn--)[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;

export const slugFromName = (name: string) =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/, "");

export const isValidAppSlug = (slug: string) => SLUG_PATTERN.test(slug);

export const isHttpsUrl = (value: string) =>
  URL.canParse(value) && new URL(value).protocol === "https:";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const isAllowedRedirectUri = (value: string) => {
  if (!URL.canParse(value)) return false;

  const url = new URL(value);

  if (url.hash !== "" || url.username !== "" || url.password !== "") return false;

  return (
    url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname))
  );
};

const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

const ENV_VALUE_MAX_BYTES = 5 * 1024;

const utf8 = new TextEncoder();

export const isValidEnvKey = (key: string) => ENV_KEY_PATTERN.test(key);

export const isValidEnvValue = (value: string) =>
  value.length > 0 && !value.includes("\0") && utf8.encode(value).length <= ENV_VALUE_MAX_BYTES;

const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

const GITHUB_REPOSITORY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

export const isValidDomain = (domain: string) =>
  domain.length <= 253 && DOMAIN_PATTERN.test(domain);

export const isValidGithubRepository = (repository: string) =>
  GITHUB_REPOSITORY_PATTERN.test(repository);

const SOURCE_REPOSITORY_NAME_MAX = 96;

const SOURCE_REPOSITORY_NAME_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;

export const isValidSourceRepositoryName = (name: string) =>
  name.length <= SOURCE_REPOSITORY_NAME_MAX && SOURCE_REPOSITORY_NAME_PATTERN.test(name);

export const githubRefOf = (branchOrRef: string) =>
  branchOrRef.startsWith("refs/") ? branchOrRef : `refs/heads/${branchOrRef}`;

const DOMAIN_CHALLENGE_LABEL = "_reintersect-challenge";

const DOMAIN_CHALLENGE_PREFIX = "reintersect-app-verification=";

export const domainChallenge = ({ domain, token }: { domain: string; token: string }) => ({
  name: `${DOMAIN_CHALLENGE_LABEL}.${domain}`,
  value: `${DOMAIN_CHALLENGE_PREFIX}${token}`,
});
