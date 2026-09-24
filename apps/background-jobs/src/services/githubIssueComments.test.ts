import {
  type HttpBody,
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createGithubIssueComment, updateGithubIssueComment } from "./githubIssueComments";

const comment = {
  id: 9001,
  html_url: "https://github.com/acme/widget/issues/42#issuecomment-9001",
};

const jsonBody = (request: HttpClientRequest.HttpClientRequest) => {
  expect(request.body._tag).toBe("Uint8Array");

  return JSON.parse(new TextDecoder().decode((request.body as HttpBody.Uint8Array).body));
};

interface FakeClientOptions {
  readonly requests: Array<HttpClientRequest.HttpClientRequest>;
  readonly status?: number;
}

const fakeClient = (options: FakeClientOptions) =>
  HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
    options.requests.push(request);

    return Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify(comment), {
          status: options.status ?? 201,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
  });

describe("githubIssueComments", () => {
  it.effect("posts the body to the issue comments path and maps the created comment", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const created = yield* createGithubIssueComment({
        accessToken: "installation-token",
        client: fakeClient({ requests }),
        repositoryFullName: "acme/widget",
        number: 42,
        body: "**Reintersect context**",
      });

      expect(created).toEqual({ id: "9001", url: comment.html_url });
      expect(requests).toHaveLength(1);
      expect(requests[0]?.method).toBe("POST");
      expect(requests[0]?.url).toBe("https://api.github.com/repos/acme/widget/issues/42/comments");
      expect(requests[0]?.headers.authorization).toBe("Bearer installation-token");
      expect(jsonBody(requests[0] as HttpClientRequest.HttpClientRequest)).toEqual({
        body: "**Reintersect context**",
      });
    });
  });

  it.effect("names the failed operation when GitHub answers with a non-2xx status", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const posted = yield* createGithubIssueComment({
        accessToken: "installation-token",
        client: fakeClient({ requests, status: 500 }),
        repositoryFullName: "acme/widget",
        number: 42,
        body: "**Reintersect context**",
      }).pipe(Effect.flip);
      const updated = yield* updateGithubIssueComment({
        accessToken: "installation-token",
        client: fakeClient({ requests, status: 404 }),
        repositoryFullName: "acme/widget",
        commentId: "9001",
        body: "**Reintersect context** (edited)",
      }).pipe(Effect.flip);

      expect(posted._tag).toBe("CodingGithubUnavailableError");
      expect(posted.operation).toBe("post the comment");
      expect(updated._tag).toBe("CodingGithubUnavailableError");
      expect(updated.operation).toBe("update the comment");
    });
  });

  it.effect("patches the stored comment and maps the updated comment", () => {
    const requests: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const updated = yield* updateGithubIssueComment({
        accessToken: "installation-token",
        client: fakeClient({ requests, status: 200 }),
        repositoryFullName: "acme/widget",
        commentId: "9001",
        body: "**Reintersect context** (edited)",
      });

      expect(updated).toEqual({ id: "9001", url: comment.html_url });
      expect(requests).toHaveLength(1);
      expect(requests[0]?.method).toBe("PATCH");
      expect(requests[0]?.url).toBe(
        "https://api.github.com/repos/acme/widget/issues/comments/9001",
      );
      expect(jsonBody(requests[0] as HttpClientRequest.HttpClientRequest)).toEqual({
        body: "**Reintersect context** (edited)",
      });
    });
  });
});
