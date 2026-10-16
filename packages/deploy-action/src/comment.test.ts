import { describe, expect, it } from "@effect/vitest";
import { REINTERSECT_APP_RECONSENT_NOTE } from "@reintersect/api/apps";
import { Effect } from "effect";
import { upsertPreviewComment } from "./comment";
import { deployedVersion, fakeComments } from "./testFixtures";

const SHA = "0123456789abcdef0123456789abcdef01234567";

const APP_1_MARKER = "<!-- reintersect-deploy:app_1 -->";

describe("upsertPreviewComment", () => {
  it.effect("creates one comment with the version, status and playground link", () => {
    const comments = fakeComments([
      { id: 1, body: "Looks good", url: "https://github.com/c/1", authorIsBot: false },
    ]);

    return Effect.gen(function* () {
      const comment = yield* upsertPreviewComment({
        pullRequest: 7,
        appId: "app_1",
        sha: SHA,
        version: deployedVersion(),
      });

      expect(comments.comments.size).toBe(2);
      expect(comments.comments.get(1)?.body).toBe("Looks good");
      expect(comment.body.startsWith(APP_1_MARKER)).toBe(true);
      expect(comment.body).toContain("| Version | `ver_9` (#12) |");
      expect(comment.body).toContain("| Status | preview |");
      expect(comment.body).toContain(
        "| Playground | [Open the playground](https://app.reintersect.com/dev/app_1?version=ver_9) |",
      );
      expect(comment.body).toContain("Deployed from 0123456.");
      expect(comment.body).not.toContain("—");
    }).pipe(Effect.provide(comments.layer));
  });

  it.effect("says when there is no playground link", () => {
    const comments = fakeComments();

    return Effect.gen(function* () {
      const comment = yield* upsertPreviewComment({
        pullRequest: 7,
        appId: "app_1",
        sha: SHA,
        version: deployedVersion({ playgroundUrl: null }),
      });

      expect(comment.body).toContain("| Playground | Not available |");
    }).pipe(Effect.provide(comments.layer));
  });

  it.effect("updates the app's own comment on later previews and leaves other apps alone", () => {
    const comments = fakeComments([
      { id: 5, body: `${APP_1_MARKER}\nold`, url: "https://github.com/c/5", authorIsBot: true },
      {
        id: 6,
        body: "<!-- reintersect-deploy:app_2 -->\nother app",
        url: "https://github.com/c/6",
        authorIsBot: true,
      },
    ]);

    return Effect.gen(function* () {
      const comment = yield* upsertPreviewComment({
        pullRequest: 7,
        appId: "app_1",
        sha: SHA,
        version: deployedVersion({ id: "ver_10", number: 13 }),
      });

      expect(comment.id).toBe(5);
      expect(comments.comments.size).toBe(2);
      expect(comments.comments.get(5)?.body).toContain("`ver_10` (#13)");
      expect(comments.comments.get(6)?.body).toContain("other app");
    }).pipe(Effect.provide(comments.layer));
  });

  it.effect("never overwrites a person's comment that quotes the marker", () => {
    const quoted = `${APP_1_MARKER}\nWhy does the preview say this?`;
    const comments = fakeComments([
      { id: 8, body: quoted, url: "https://github.com/c/8", authorIsBot: false },
    ]);

    return Effect.gen(function* () {
      const comment = yield* upsertPreviewComment({
        pullRequest: 7,
        appId: "app_1",
        sha: SHA,
        version: deployedVersion(),
      });

      expect(comment.id).not.toBe(8);
      expect(comments.comments.get(8)?.body).toBe(quoted);
      expect(comments.comments.size).toBe(2);
    }).pipe(Effect.provide(comments.layer));
  });

  it.effect("adds the shared reconsent note when installs wait for an admin", () => {
    const comments = fakeComments();

    return Effect.gen(function* () {
      const comment = yield* upsertPreviewComment({
        pullRequest: 7,
        appId: "app_1",
        sha: SHA,
        version: deployedVersion({ reconsentRequired: true }),
      });

      expect(comment.body.endsWith(`\n\n${REINTERSECT_APP_RECONSENT_NOTE}`)).toBe(true);
    }).pipe(Effect.provide(comments.layer));
  });
});
