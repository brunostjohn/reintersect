import { Array, Predicate, Record } from "effect";

export const CONNECT_INVITE_PARAM = "connectInvite";

export const CHAT_INSTALL_PARAM = "install";

export const INVITE_CODE_PARAM = "code";

const BEARER_PARAMS = [CONNECT_INVITE_PARAM, CHAT_INSTALL_PARAM, INVITE_CODE_PARAM];

const SEGMENT = String.raw`[^/?#\s"'<>()[\]{},;]+`;

const SEGMENT_END = String.raw`(?:[/?#\s"'<>()[\]{},;]|$)`;

const MAY_CARRY_SECRET = /\/connect|\/auth\/join\/|[?&](?:connectInvite|install|code)=/;

const QUERY = /\?[^#\s"'<>]*/g;

const MAX_DEPTH = 12;

const pathRule = (pattern: string, replacement: string) =>
  [new RegExp(pattern, "g"), replacement] as const;

const BEARER_PATHS = [
  pathRule(`/auth/join/${SEGMENT}`, "/auth/join/:token"),
  pathRule(`/connect/join/${SEGMENT}`, "/connect/join/:token"),
  pathRule(`/connect/invite/${SEGMENT}`, "/connect/invite/:token"),
  pathRule(`/connect/view/${SEGMENT}/${SEGMENT}`, "/connect/view/:connectionId/:key"),
  pathRule(`/connect/avatar/${SEGMENT}/${SEGMENT}`, "/connect/avatar/:actorId/:key"),
  pathRule(
    `/connect/slack/install/(?!begin${SEGMENT_END})${SEGMENT}`,
    "/connect/slack/install/:nonce",
  ),
  pathRule(
    `/connect/discord/install/(?!begin${SEGMENT_END})${SEGMENT}`,
    "/connect/discord/install/:nonce",
  ),
  pathRule(
    `/connect/(?!(?:join|invite|view|avatar|slack|discord)${SEGMENT_END})${SEGMENT}/${SEGMENT}`,
    "/connect/:connectionId/:key",
  ),
  pathRule(`(/connect/:connectionId/:key/c/)${SEGMENT}`, "$1:postId"),
];

const redactQuery = (query: string) => {
  const params = new URLSearchParams(query);
  if (!Array.some(BEARER_PARAMS, (param) => params.has(param))) return query;

  Array.forEach(BEARER_PARAMS, (param) => params.delete(param));
  const rest = params.toString();

  return rest === "" ? "" : `?${rest}`;
};

export const redactBearerText = (text: string) => {
  if (!MAY_CARRY_SECRET.test(text)) return text;

  return Array.reduce(BEARER_PATHS, text.replace(QUERY, redactQuery), (redacted, [pattern, to]) =>
    redacted.replace(pattern, to),
  );
};

export const carriesBearerSecret = (text: string) => redactBearerText(text) !== text;

const isPlainRecord = (value: unknown): value is Record.ReadonlyRecord<string, unknown> =>
  Predicate.isRecord(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

const redactAtDepth = (value: unknown, depth: number): unknown => {
  if (Predicate.isString(value)) return redactBearerText(value);
  if (depth === MAX_DEPTH) return value;
  if (Array.isArray(value)) return Array.map(value, (item) => redactAtDepth(item, depth + 1));
  if (isPlainRecord(value)) return Record.map(value, (item) => redactAtDepth(item, depth + 1));

  return value;
};

export const redactBearerValues = <A>(value: A) => redactAtDepth(value, 0) as A;
