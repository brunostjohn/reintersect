import type { HttpBodyError } from "@effect/platform/HttpBody";
import type { RequestError, ResponseError } from "@effect/platform/HttpClientError";
import type { ConfigError } from "effect/ConfigError";
import type { ParseError } from "effect/ParseResult";
import { Match } from "effect";

export interface SafeErrorProjection {
  readonly tag: string;
  readonly description: string;
  readonly method?: string;
  readonly url?: string;
  readonly status?: number;
}

const urlWithoutQuery = (url: string) => url.split("?")[0] ?? url;

export const projectRequestFailure = (
  error: ParseError | RequestError | ResponseError | HttpBodyError,
): SafeErrorProjection =>
  Match.value(error).pipe(
    Match.tag("ParseError", (parse) => ({
      tag: parse._tag,
      description: `The payload did not match the expected schema (${parse.issue._tag})`,
    })),
    Match.tag("RequestError", (request) => ({
      tag: request._tag,
      description: request.description ?? request.reason,
      method: request.request.method,
      url: urlWithoutQuery(request.request.url),
    })),
    Match.tag("ResponseError", (response) => ({
      tag: response._tag,
      description: response.description ?? response.reason,
      method: response.request.method,
      url: urlWithoutQuery(response.request.url),
      status: response.response.status,
    })),
    Match.tag("HttpBodyError", (body) => ({
      tag: body._tag,
      description: `The request body could not be created (${body.reason._tag})`,
    })),
    Match.exhaustive,
  );

export const projectConfigFailure = (error: Pick<ConfigError, "_tag">): SafeErrorProjection => ({
  tag: error._tag,
  description: "A required configuration value could not be read",
});
