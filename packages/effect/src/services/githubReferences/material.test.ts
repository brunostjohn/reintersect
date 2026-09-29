import { HttpClient, HttpClientResponse, UrlParams } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Exit, Option } from "effect";
import { parseGithubReferenceUrl } from "#schema/externalReferences/github";
import { ExternalReferenceNotFound } from "#schema/externalReferences/index";
import { SourceMaterialUnsupported } from "#services/decisionSourceMaterial/types";
import { githubReferenceClient } from "./credentials";
import { GITHUB_MATERIAL_PAGE_LIMIT, readGithubMaterial } from "./material";

const ISSUE = {
  body: "Issue body",
  html_url: "https://github.com/acme/repo/issues/42",
  created_at: "2026-09-20T00:00:00Z",
  user: { login: "author" },
};

const comment = (id: number, body: string | null, createdAt: string) => ({
  id,
  body,
  html_url: `https://github.com/acme/repo/issues/42#issuecomment-${id}`,
  created_at: createdAt,
  user: { login: `user-${id}` },
});

const review = (id: number, body: string | null, submittedAt: string) => ({
  id,
  body,
  html_url: `https://github.com/acme/repo/pull/42#pullrequestreview-${id}`,
  submitted_at: submittedAt,
  user: { login: `reviewer-${id}` },
  state: "COMMENTED",
});

interface Route {
  readonly body: unknown;
  readonly status?: number;
  readonly lastPage?: number;
}

const stubClient = (routes: (url: string) => Route, requested: string[] = []) =>
  githubReferenceClient(
    HttpClient.make((request) =>
      Effect.sync(() => {
        const url = `${request.url}?${UrlParams.toString(request.urlParams)}`;
        requested.push(url);
        const { body, status = 200, lastPage } = routes(url);

        return HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(body), {
            status,
            headers: {
              "content-type": "application/json",
              ...(lastPage === undefined
                ? {}
                : {
                    link: `<https://api.github.com/items?per_page=100&page=${lastPage}>; rel="last"`,
                  }),
            },
          }),
        );
      }),
    ),
    "token",
  );

const targetOf = (url: string) => {
  const parsed = parseGithubReferenceUrl(url);
  if (!parsed) throw new Error(`Invalid fixture url ${url}`);

  return parsed;
};

const target = (kind: "issue" | "pull_request") =>
  targetOf(`https://github.com/acme/repo/${kind === "issue" ? "issues" : "pull"}/42`);

describe("readGithubMaterial", () => {
  it.effect("flags bot-authored parts and strips HTML comments from bodies", () =>
    Effect.gen(function* () {
      const client = stubClient((url) =>
        url.includes("/comments")
          ? {
              body: [
                {
                  ...comment(
                    7,
                    "<!-- preview-marker -->\nPreview deployed to https://example.test",
                    "2026-09-21T00:00:00Z",
                  ),
                  user: { login: "mintlify[bot]", type: "Bot" },
                },
                { ...comment(8, "<!-- only a marker -->", "2026-09-22T00:00:00Z") },
              ],
            }
          : { body: ISSUE },
      );

      const material = yield* readGithubMaterial({ client, target: target("issue") });

      expect(material.parts.map((part) => [part.partId, part.bot, part.text])).toEqual([
        ["body", false, "Issue body"],
        ["comment:7", true, "Preview deployed to https://example.test"],
      ]);
    }),
  );

  it.effect("reads the body plus issue, review and inline comments in chronological order", () =>
    Effect.gen(function* () {
      const client = stubClient((url) => {
        if (url.includes("/issues/42/comments")) {
          return { body: [comment(3, "Third", "2026-09-23T00:00:00Z")] };
        }
        if (url.includes("/pulls/42/comments")) {
          return { body: [comment(1, "First inline", "2026-09-21T00:00:00Z")] };
        }
        if (url.includes("/pulls/42/reviews")) {
          return {
            body: [
              review(2, "Second review", "2026-09-22T00:00:00Z"),
              review(9, "", "2026-09-24T00:00:00Z"),
            ],
          };
        }

        return { body: ISSUE };
      });

      const material = yield* readGithubMaterial({ client, target: target("pull_request") });

      expect(material.omittedKinds).toEqual([]);
      expect(material.parts.map((part) => part.partId)).toEqual([
        "body",
        "review-comment:1",
        "review:2",
        "comment:3",
      ]);
      expect(material.parts[0]).toMatchObject({
        kind: "body",
        author: "author",
        text: "Issue body",
      });
      expect(material.parts[2]).toMatchObject({ kind: "comment", author: "reviewer-2" });
    }),
  );

  it.effect("skips pull request endpoints for an issue and drops empty bodies", () =>
    Effect.gen(function* () {
      const requested: string[] = [];
      const client = stubClient(
        (url) =>
          url.includes("/comments")
            ? {
                body: [
                  comment(1, null, "2026-09-21T00:00:00Z"),
                  comment(2, "Kept", "2026-09-22T00:00:00Z"),
                ],
              }
            : { body: { ...ISSUE, body: null } },
        requested,
      );

      const material = yield* readGithubMaterial({ client, target: target("issue") });

      expect(material.parts.map((part) => part.partId)).toEqual(["comment:2"]);
      expect(Array.some(requested, (url) => url.includes("/pulls/"))).toBe(false);
    }),
  );

  it.effect("keeps the opening and newest comment pages and reports the omitted middle", () =>
    Effect.gen(function* () {
      const requested: string[] = [];
      const client = stubClient((url) => {
        if (!url.includes("/comments")) return { body: ISSUE };

        const page = Number(new URL(url).searchParams.get("page"));
        return {
          body: [comment(page, `Page ${page}`, `2026-09-2${page}T00:00:00Z`)],
          lastPage: 5,
        };
      }, requested);

      const material = yield* readGithubMaterial({ client, target: target("issue") });

      expect(
        Array.filterMap(requested, (url) =>
          url.includes("/comments")
            ? Option.some(Number(new URL(url).searchParams.get("page")))
            : Option.none(),
        ),
      ).toEqual([1, 5]);
      expect(Array.map(material.parts, (part) => part.text)).toEqual([
        "Issue body",
        "Page 1",
        "Page 5",
      ]);
      expect(material.omittedKinds).toEqual(["comment"]);
    }),
  );

  it.effect("reads every page within the limit without reporting omissions", () =>
    Effect.gen(function* () {
      const client = stubClient((url) => {
        if (!url.includes("/comments")) return { body: ISSUE };

        const page = Number(new URL(url).searchParams.get("page"));
        return {
          body: [comment(page, `Page ${page}`, `2026-09-2${page}T00:00:00Z`)],
          lastPage: GITHUB_MATERIAL_PAGE_LIMIT,
        };
      });

      const material = yield* readGithubMaterial({ client, target: target("issue") });

      expect(material.parts).toHaveLength(1 + GITHUB_MATERIAL_PAGE_LIMIT);
      expect(material.omittedKinds).toEqual([]);
    }),
  );

  it.effect("fails typed for unsupported kinds and missing issues", () =>
    Effect.gen(function* () {
      const client = stubClient(() => ({ body: { message: "Not Found" }, status: 404 }));

      const unsupported = yield* readGithubMaterial({
        client,
        target: targetOf("https://github.com/acme/repo"),
      }).pipe(Effect.exit);
      const missing = yield* readGithubMaterial({ client, target: target("issue") }).pipe(
        Effect.exit,
      );

      expect(unsupported).toStrictEqual(
        Exit.fail(new SourceMaterialUnsupported({ provider: "github", kind: "repository" })),
      );
      expect(missing).toStrictEqual(
        Exit.fail(
          new ExternalReferenceNotFound({ message: "Reference was not found or is inaccessible" }),
        ),
      );
    }),
  );
});
