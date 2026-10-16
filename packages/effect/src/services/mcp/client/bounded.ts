import type { FetchLike } from "@modelcontextprotocol/client";
import { Array, Option } from "effect";
import { McpResponseTooLargeError } from "./errors";

const POST_METHOD = "POST";

const DEFAULT_METHOD = "GET";

const BLANK_LINE = /(?:\r\n|\n|\r(?!\n))(?:\r\n|\n|\r(?!\n))/gu;

const CARRIED_CHARACTERS = 3;

const CARRIAGE_RETURN = "\r";

const byteLimit = (limitBytes: number) => {
  const received = { bytes: 0 };

  return new TransformStream<Uint8Array, Uint8Array>({
    transform: (chunk, controller) => {
      received.bytes += chunk.byteLength;

      if (received.bytes > limitBytes) {
        controller.error(new McpResponseTooLargeError({ limitBytes }));
        return;
      }

      controller.enqueue(chunk);
    },
  });
};

const eventLimit = (limitBytes: number) => {
  const event = { bytes: 0, carried: "" };

  return new TransformStream<Uint8Array, Uint8Array>({
    transform: (chunk, controller) => {
      const text = event.carried + Buffer.from(chunk).toString("latin1");
      const searchable = text.endsWith(CARRIAGE_RETURN) ? text.slice(0, -1) : text;

      event.bytes = Option.match(Array.last(Array.fromIterable(searchable.matchAll(BLANK_LINE))), {
        onNone: () => event.bytes + chunk.byteLength,
        onSome: (boundary) => text.length - boundary.index - boundary[0].length,
      });
      event.carried = text.slice(-CARRIED_CHARACTERS);

      if (event.bytes > limitBytes) {
        controller.error(new McpResponseTooLargeError({ limitBytes }));
        return;
      }

      controller.enqueue(chunk);
    },
  });
};

const throughLimit = (response: Response, limit: TransformStream<Uint8Array, Uint8Array>) =>
  response.body === null
    ? response
    : new Response(response.body.pipeThrough(limit), {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });

export const limitedResponse = (response: Response, limitBytes: number) =>
  throughLimit(response, byteLimit(limitBytes));

export interface BoundedFetchOptions {
  readonly fetch: FetchLike;
  readonly limitBytes: number;
}

export const boundedFetch =
  ({ fetch, limitBytes }: BoundedFetchOptions): FetchLike =>
  async (input, init) => {
    const response = await fetch(input, init);

    return throughLimit(
      response,
      (init?.method ?? DEFAULT_METHOD).toUpperCase() === POST_METHOD
        ? byteLimit(limitBytes)
        : eventLimit(limitBytes),
    );
  };
