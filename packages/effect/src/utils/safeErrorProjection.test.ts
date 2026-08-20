import { HttpBody, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { RequestError, ResponseError } from "@effect/platform/HttpClientError";
import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { projectRequestFailure } from "./safeErrorProjection";

const tokenRequest = HttpClientRequest.post("https://provider.example/oauth/token?state=abc").pipe(
  HttpClientRequest.setBody(
    HttpBody.text(JSON.stringify({ refresh_token: "SECRET-REFRESH-TOKEN" }), "application/json"),
  ),
);

describe("projectRequestFailure", () => {
  it("keeps method and query-free url for a request failure and drops the body", () => {
    const projection = projectRequestFailure(
      new RequestError({ request: tokenRequest, reason: "Transport" }),
    );

    expect(projection).toEqual({
      tag: "RequestError",
      description: "Transport",
      method: "POST",
      url: "https://provider.example/oauth/token",
    });
    expect(JSON.stringify(projection)).not.toContain("SECRET-REFRESH-TOKEN");
  });

  it("keeps the status for a response failure and drops request and response bodies", () => {
    const response = HttpClientResponse.fromWeb(
      tokenRequest,
      new Response(JSON.stringify({ error: "server_error" }), { status: 503 }),
    );
    const projection = projectRequestFailure(
      new ResponseError({ request: tokenRequest, response, reason: "StatusCode" }),
    );

    expect(projection).toEqual({
      tag: "ResponseError",
      description: "StatusCode",
      method: "POST",
      url: "https://provider.example/oauth/token",
      status: 503,
    });
    expect(JSON.stringify(projection)).not.toContain("SECRET-REFRESH-TOKEN");
  });

  it("reduces a parse failure to its issue tag without the decoded actual", () => {
    const decoded = Schema.decodeUnknownEither(Schema.Struct({ access_token: Schema.String }))({
      access_token: 7,
      refresh_token: "SECRET-REFRESH-TOKEN",
    });
    const error = Either.getOrThrowWith(Either.flip(decoded), () => new Error("expected failure"));

    const projection = projectRequestFailure(error);

    expect(projection.tag).toBe("ParseError");
    expect(JSON.stringify(projection)).not.toContain("SECRET-REFRESH-TOKEN");
  });
});
