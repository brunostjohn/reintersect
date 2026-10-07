const REDACTED = "[Redacted]";

const EXACT_VALUE_MIN_LENGTH = 4;
export const SECRET_KEY_NAME = /SECRET|TOKEN|PASSWORD|PASSWD|KEY|CREDENTIAL|AUTH|COOKIE/i;

const SECRET_ASSIGNMENT =
  /(\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|auth(?:orization)?|cookie|client[_-]?secret|password|passwd|secret|token)\b\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/gi;
const JSON_SECRET =
  /(["'](?:api[_-]?key|access[_-]?token|refresh[_-]?token|auth(?:orization)?|cookie|client[_-]?secret|password|passwd|secret|token)["']\s*:\s*)("[^"]*"|'[^']*'|[^\s,}]+)/gi;
const URL_CREDENTIALS = /(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi;
const BEARER_TOKEN = /(\bBearer\s+)[A-Za-z0-9._~+/-]+=*/gi;
export const SECRET_TOKEN =
  /\b(?:github_pat_[A-Za-z0-9_]+|gh[opsu]_[A-Za-z0-9]+|sk-[A-Za-z0-9_-]{16,}|npm_[A-Za-z0-9]+|xox[baprs]-[A-Za-z0-9-]+|AKIA[A-Z0-9]{16})\b/g;
const PRIVATE_KEY = /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g;
export const PRIVATE_KEY_HEADER = /-----BEGIN [^-]*PRIVATE KEY-----/;

const SHELL_REFERENCE = /^["']?\$/u;

const redactedValue = (value: string) => {
  if (SHELL_REFERENCE.test(value)) return value;
  if (value.startsWith('"')) return `"${REDACTED}"`;
  if (value.startsWith("'")) return `'${REDACTED}'`;

  return REDACTED;
};

const redactableValues = (sensitiveValues: Iterable<string>) =>
  [...new Set(sensitiveValues)].filter(
    (sensitiveValue) => sensitiveValue.length >= EXACT_VALUE_MIN_LENGTH,
  );

export const redactExactValues = (value: string, sensitiveValues: Iterable<string>) =>
  redactableValues(sensitiveValues)
    .sort((left, right) => right.length - left.length)
    .reduce((redacted, sensitiveValue) => redacted.replaceAll(sensitiveValue, REDACTED), value);

const longestTrailingPrefix = (value: string, sensitiveValue: string) =>
  Array.from(
    { length: sensitiveValue.length - 1 },
    (_, index) => sensitiveValue.length - 1 - index,
  ).find((length) => value.endsWith(sensitiveValue.slice(0, length))) ?? 0;

export const trailingSecretPrefixLength = (value: string, sensitiveValues: Iterable<string>) =>
  redactableValues(sensitiveValues).reduce(
    (longest, sensitiveValue) => Math.max(longest, longestTrailingPrefix(value, sensitiveValue)),
    0,
  );

export const redactSecrets = (value: string, sensitiveValues: Iterable<string> = []) =>
  redactExactValues(value, sensitiveValues)
    .replace(
      PRIVATE_KEY,
      (privateKey) => `${REDACTED}${"\n".repeat(privateKey.split("\n").length - 1)}`,
    )
    .replace(URL_CREDENTIALS, `$1${REDACTED}@`)
    .replace(BEARER_TOKEN, `$1${REDACTED}`)
    .replace(
      JSON_SECRET,
      (_, prefix: string, secretValue: string) => `${prefix}${redactedValue(secretValue)}`,
    )
    .replace(
      SECRET_ASSIGNMENT,
      (_, prefix: string, secretValue: string) => `${prefix}${redactedValue(secretValue)}`,
    )
    .replace(SECRET_TOKEN, REDACTED);
