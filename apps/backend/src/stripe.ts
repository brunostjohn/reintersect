import { startSpan } from "@sentry/node";
// @ts-expect-error - stripe changed something, im not fixin it yet
import Stripe, { type HttpClientInterface } from "stripe";
import { env } from "@/env";

export type RequestHeaders = Record<string, string | number | string[]>;
export type ResponseHeaderValue = string | string[];
export type ResponseHeaders = Record<string, ResponseHeaderValue>;

export function parseHttpHeaderAsString<K extends keyof RequestHeaders>(
  header: RequestHeaders[K],
): string {
  if (Array.isArray(header)) {
    return header.join(", ");
  }
  return String(header);
}

export function parseHeadersForFetch(headers: RequestHeaders): [string, string][] {
  return Object.entries(headers).map(([key, value]) => [key, parseHttpHeaderAsString(value)]);
}

type FetchWithTimeout = (url: string, init: RequestInit, timeout: number) => Promise<Response>;

type TimeoutError = TypeError & { code?: string };

/**
 * HTTP client which uses a `fetch` function to issue requests.
 *
 * By default relies on the global `fetch` function, but an optional function
 * can be passed in. If passing in a function, it is expected to match the Web
 * Fetch API. As an example, this could be the function provided by the
 * node-fetch package (https://github.com/node-fetch/node-fetch).
 */
export class FetchHttpClient implements HttpClientInterface {
  private readonly _fetchFn: FetchWithTimeout;
  static CONNECTION_CLOSED_ERROR_CODES = ["ECONNRESET", "EPIPE"];
  static TIMEOUT_ERROR_CODE = "ETIMEDOUT";

  constructor(fetchFn?: typeof fetch) {
    // Default to global fetch if available
    if (!fetchFn) {
      if (!globalThis.fetch) {
        throw new Error(
          "fetch() function not provided and is not defined in the global scope. " +
            "You must provide a fetch implementation.",
        );
      }
      // biome-ignore lint/style/noParameterAssign: stripe wants this, again
      fetchFn = globalThis.fetch;
    }

    // Both timeout behaviors differs from Node:
    // - Fetch uses a single timeout for the entire length of the request.
    // - Node is more fine-grained and resets the timeout after each stage of the request.
    if (globalThis.AbortController) {
      // Utilise native AbortController if available
      // AbortController was added in Node v15.0.0, v14.17.0
      this._fetchFn = FetchHttpClient.makeFetchWithAbortTimeout(fetchFn);
    } else {
      // Fall back to racing against a timeout promise if not available in the runtime
      // This does not actually cancel the underlying fetch operation or resources
      this._fetchFn = FetchHttpClient.makeFetchWithRaceTimeout(fetchFn);
    }
  }

  /** Helper to make a consistent timeout error across implementations. */
  static makeTimeoutError(): TimeoutError {
    const timeoutErr: TimeoutError = new TypeError(FetchHttpClient.TIMEOUT_ERROR_CODE);
    timeoutErr.code = FetchHttpClient.TIMEOUT_ERROR_CODE;
    return timeoutErr;
  }

  private static makeFetchWithRaceTimeout(fetchFn: typeof fetch): FetchWithTimeout {
    return (url, init, timeout): Promise<Response> => {
      let pendingTimeoutId: ReturnType<typeof setTimeout> | null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        pendingTimeoutId = setTimeout(() => {
          pendingTimeoutId = null;
          reject(FetchHttpClient.makeTimeoutError());
        }, timeout);
      });

      const fetchPromise = fetchFn(url, init);
      return Promise.race([fetchPromise, timeoutPromise]).finally(() => {
        if (pendingTimeoutId) {
          clearTimeout(pendingTimeoutId);
        }
      });
    };
  }

  private static makeFetchWithAbortTimeout(fetchFn: typeof fetch): FetchWithTimeout {
    return async (url, init, timeout): Promise<Response> => {
      // Use AbortController because AbortSignal.timeout() was added later in Node v17.3.0, v16.14.0
      const abort = new AbortController();
      let timeoutId: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        timeoutId = null;
        abort.abort(FetchHttpClient.makeTimeoutError());
      }, timeout);
      try {
        return await fetchFn(url, {
          ...init,
          signal: abort.signal,
        });
      } catch (err) {
        // Some implementations, like node-fetch, do not respect the reason passed to AbortController.abort()
        // and instead it always throws an AbortError
        // We catch this case to normalise all timeout errors
        if ((err as { name: string }).name === "AbortError") {
          throw FetchHttpClient.makeTimeoutError();
        }
        throw err;
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
      }
    };
  }

  /** @override. */
  getClientName(): string {
    return "fetch";
  }

  // biome-ignore lint/complexity/useMaxParams: stripe provided interface, no control over the parameters
  async makeRequest(
    host: string,
    port: string,
    path: string,
    method: string,
    headers: RequestHeaders,
    requestData: string,
    protocol: string,
    timeout: number,
  ): Promise<Stripe.HttpClientResponse> {
    // @ts-expect-error - some weird shit but it works so whatever
    return await startSpan({ op: "http.client", name: `${method} ${path}` }, async (span) => {
      const isInsecureConnection = protocol === "http";

      const url = new URL(path, `${isInsecureConnection ? "http" : "https"}://${host}`);
      url.port = port;

      // For methods which expect payloads, we should always pass a body value
      // even when it is empty. Without this, some JS runtimes (eg. Deno) will
      // inject a second Content-Length header. See https://github.com/stripe/stripe-node/issues/1519
      // for more details.
      const methodHasPayload = method === "POST" || method === "PUT" || method === "PATCH";
      const body = requestData || (methodHasPayload ? "" : undefined);

      span.setAttribute("http.request.method", method);
      span.setAttribute("server.address", url.hostname);
      span.setAttribute("server.port", url.port || undefined);
      span.setAttribute("external.service", "stripe");

      const res = await this._fetchFn(
        url.toString(),
        {
          method,
          headers: parseHeadersForFetch(headers),
          body: typeof body === "object" ? JSON.stringify(body) : body,
        },
        timeout,
      );

      span.setAttribute("http.response.status_code", res.status);
      span.setAttribute("http.response_content_length", Number(res.headers.get("content-length")));

      return new FetchHttpClientResponse(res);
    });
  }
}

export interface HttpClientResponseInterface {
  getStatusCode: () => number;
  getHeaders: () => ResponseHeaders;
  getRawResponse: () => unknown;
  toStream: (streamCompleteCallback: () => void) => unknown;
  toJSON: () => Promise<any>;
}

export class FetchHttpClientResponse implements HttpClientResponseInterface {
  _res: Response;
  _statusCode: number;
  _headers: ResponseHeaders;
  constructor(res: Response) {
    this._statusCode = res.status;
    this._headers = FetchHttpClientResponse._transformHeadersToObject(res.headers);
    this._res = res;
  }

  getStatusCode(): number {
    return this._statusCode;
  }

  getHeaders(): ResponseHeaders {
    return this._headers;
  }

  getRawResponse(): Response {
    return this._res;
  }

  toStream(streamCompleteCallback: () => void): ReadableStream<Uint8Array> | null {
    // Unfortunately `fetch` does not have event handlers for when the stream is
    // completely read. We therefore invoke the streamCompleteCallback right
    // away. This callback emits a response event with metadata and completes
    // metrics, so it's ok to do this without waiting for the stream to be
    // completely read.
    streamCompleteCallback();

    // Fetch's `body` property is expected to be a readable stream of the body.
    return this._res.body;
  }

  // biome-ignore lint/suspicious/noExplicitAny: stripe provided interface, no control over the return type
  toJSON(): Promise<any> {
    return this._res.json();
  }

  static _transformHeadersToObject(headers: Headers): ResponseHeaders {
    // Fetch uses a Headers instance so this must be converted to a barebones
    // JS object to meet the HttpClient interface.
    const headersObj: ResponseHeaders = {};
    for (const entry of headers) {
      if (!Array.isArray(entry) || entry.length !== 2) {
        throw new Error(
          "Response objects produced by the fetch function given to FetchHttpClient do not have an iterable headers map. Response#headers should be an iterable object.",
        );
      }

      headersObj[entry[0]] = entry[1];
    }

    return headersObj;
  }
}

export const stripe = new Stripe(env.STRIPE_SECRET_KEY_V2, {
  apiVersion: "2025-12-15.clover",
  httpClient: new FetchHttpClient(),
});
