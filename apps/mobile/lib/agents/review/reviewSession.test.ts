/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CodingReviewResponse } from "@reintersect/effect/codingReview";
import type { ReviewTransport, ReviewWatchListener } from "./types";
import { fixtureReviewTransport, reviewFixtureReady } from "./reviewFixtures";
import { REVIEW_LIVE_DROP_LIMIT, ReviewSession } from "./reviewSession";

const flush = () => new Promise((resolve) => setImmediate(resolve));

const sessionWith = (transport: ReviewTransport) =>
  new ReviewSession({ conversationId: "conv", transport });

afterEach(() => jest.useRealTimers());

it("loads the branch view when first shown and lists files in tree order", async () => {
  const session = sessionWith(fixtureReviewTransport("populated"));

  session.setActive(true);
  expect(session.getSnapshot().status).toBe("loading");
  await flush();

  const { status, files, selection } = session.getSnapshot();

  expect(status).toBe("ready");
  expect(selection.scope).toBe("branch");
  expect(files.map(({ path }) => path)).toEqual([
    "docs/packages/effect.mdx",
    "packages/effect/src/ai/adapters/claudeCode/index.ts",
    "packages/effect/src/ai/adapters/claudeCode/legacyHeaders.ts",
    "packages/effect/src/ai/adapters/claudeCode/providerOptions.ts",
  ]);
});

it("fetches patches for the wanted files and parses them", async () => {
  const session = sessionWith(fixtureReviewTransport("populated"));

  session.setActive(true);
  await flush();

  const [docs] = session.getSnapshot().files;

  if (docs === undefined) throw new Error("expected a file");

  session.patches.want([docs]);
  expect(session.patches.get(docs)).toEqual({ kind: "loading" });
  await flush();

  const patch = session.patches.get(docs);

  expect(patch?.kind).toBe("ready");
  expect(patch?.kind === "ready" && patch.patch.hunks).toHaveLength(2);
});

it("marks patches the sandbox did not keep or could not read", async () => {
  const session = sessionWith(fixtureReviewTransport("patchProblems"));

  session.setActive(true);
  await flush();
  session.patches.want(session.getSnapshot().files);
  await flush();

  const kinds = session.getSnapshot().files.map((file) => session.patches.get(file)?.kind);

  expect(kinds).toEqual(["tooLarge", "ready", "failed", "ready"]);
});

it("reports the unavailable reason and the failed state", async () => {
  const asleep = sessionWith(fixtureReviewTransport("asleep"));
  const failing = sessionWith(fixtureReviewTransport("error"));

  asleep.setActive(true);
  failing.setActive(true);
  await flush();

  expect(asleep.getSnapshot()).toMatchObject({
    status: "unavailable",
    reason: "sandboxNotRunning",
  });
  expect(failing.getSnapshot().status).toBe("failed");
});

it("refreshes quietly when the sandbox reports a change and stops after repeated drops", async () => {
  jest.useFakeTimers({ doNotFake: ["setImmediate"] });

  const watchers: ReviewWatchListener[] = [];
  const responses: CodingReviewResponse[] = [];
  const base = fixtureReviewTransport("populated", watchers);
  const transport: ReviewTransport = {
    ...base,
    review: (request, signal) => {
      responses.push(reviewFixtureReady(request));

      return base.review(request, signal);
    },
  };
  const session = sessionWith(transport);

  session.setActive(true);
  await flush();
  expect(watchers).toHaveLength(1);

  watchers[0]?.onEvent({ _tag: "Changed", paths: ["a.ts"], total: 1, git: false });
  jest.advanceTimersByTime(1000);
  await flush();
  expect(responses).toHaveLength(2);
  expect(session.getSnapshot().refreshing).toBe(false);

  for (const _ of Array.from({ length: REVIEW_LIVE_DROP_LIMIT })) watchers[0]?.onDrop();
  expect(watchers).toHaveLength(0);
});

it("ignores working tree edits while a commit is shown", async () => {
  jest.useFakeTimers({ doNotFake: ["setImmediate"] });

  const watchers: ReviewWatchListener[] = [];
  const calls: string[] = [];
  const base = fixtureReviewTransport("populated", watchers);
  const session = sessionWith({
    ...base,
    review: (request, signal) => {
      calls.push(request.scope);

      return base.review(request, signal);
    },
  });

  session.setActive(true);
  await flush();
  session.select({ scope: "commit", commit: "9f2c4e1" });
  await flush();
  watchers[0]?.onEvent({ _tag: "Changed", paths: ["a.ts"], total: 1, git: false });
  jest.advanceTimersByTime(2000);
  await flush();

  expect(calls).toEqual(["branch", "commit"]);
});

it("stops watching when hidden", async () => {
  const watchers: ReviewWatchListener[] = [];
  const session = sessionWith(fixtureReviewTransport("populated", watchers));

  session.setActive(true);
  await flush();
  session.setActive(false);

  expect(watchers).toHaveLength(0);
});
