import type { StoryReadResult, StoryWriteRequest, StoryWriteResult } from "@reintersect/story-doc";
import type { SubmitWriteCommand } from "#collab/ownership/ownerRpc";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { ConfigProvider, Effect, Layer } from "effect";
import { StoryInternalRoutes } from "#collab/internal/route";
import { StoryOwnerRouter } from "#collab/ownership/router";
import { StoryNotFoundError, StoryOwnerUnavailableError } from "#collab/types";

const SECRET = "story-collab-test-secret";

const STORY = "story-internal";

const WRITE_PATH = `/internal/stories/${STORY}/write`;

const READ_PATH = `/internal/stories/${STORY}/read`;

const WRITE_REQUEST: StoryWriteRequest = {
  origin: {
    kind: "agent",
    writeId: "w-internal",
    passGate: null,
    revisionId: null,
    steerId: null,
    requestedByMemberId: null,
  },
  ops: [{ _tag: "setTitle", emoji: null, title: "Launch" }],
  durability: "applied",
};

const WRITE_RESULT: StoryWriteResult = {
  coreSeq: 3,
  results: [{ _tag: "applied", opIndex: 0, blockIds: [], before: [], after: [], inverse: [] }],
};

const READ_RESULT: StoryReadResult = {
  doc: { type: "doc", content: [] },
  blocks: [],
  coreSeq: 3,
};

type OwnerFailure = StoryNotFoundError | StoryOwnerUnavailableError;

interface StoryAudienceFixture {
  readonly id: string;
  readonly organizationId: string;
  readonly audienceKind: "workspace" | "circle";
  readonly audienceTeamId: string | null;
}

interface FixtureOptions {
  readonly secret: string | null;
  readonly failure: OwnerFailure | null;
  readonly stories?: ReadonlyArray<StoryAudienceFixture>;
}

const SOURCE = "story-source";

const SOURCE_GATE = circleStoryGate("team-source");

const storyRow = (
  id: string,
  audience: Pick<StoryAudienceFixture, "audienceKind" | "audienceTeamId">,
): StoryAudienceFixture => ({ id, organizationId: "org1", ...audience });

const PRIVATE_SOURCE = storyRow(SOURCE, { audienceKind: "circle", audienceTeamId: "team-source" });

const WORKSPACE_TARGET = storyRow(STORY, { audienceKind: "workspace", audienceTeamId: null });

const absorbRequest = (gate: string | null) =>
  JSON.stringify({
    ...WRITE_REQUEST,
    ops: [{ _tag: "absorbStory", fromStoryId: SOURCE, gate }],
    durability: "persisted",
  });

const routesFor = ({ secret, failure, stories = [] }: FixtureOptions) => {
  const submitted: Array<{ readonly storyId: string; readonly command: SubmitWriteCommand }> = [];
  const outcome = <A>(value: A) =>
    failure === null ? Effect.succeed(value) : Effect.fail(failure);
  const router = StoryOwnerRouter.make({
    ensureView: () => Effect.dieMessage("The internal routes never ensure views"),
    loadView: () => Effect.dieMessage("The internal routes never load views"),
    submitWrite: (storyId, command) =>
      Effect.sync(() => submitted.push({ storyId, command })).pipe(
        Effect.zipRight(outcome(WRITE_RESULT)),
      ),
    readStory: () => outcome(READ_RESULT),
    retireStory: () => Effect.dieMessage("The internal routes never retire stories directly"),
  });
  const config = ConfigProvider.fromMap(
    new Map(secret === null ? [] : [["STORY_COLLAB_SERVICE_SECRET", secret]]),
  );
  const routes = HttpLayerRouter.addAll(StoryInternalRoutes).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.succeed(StoryOwnerRouter, router),
        Layer.succeed(PrismaService, {
          story: {
            findMany: () =>
              Effect.succeed(
                stories.map((story) => ({
                  audiencePairAId: null,
                  audiencePairBId: null,
                  audienceAgentConversationId: null,
                  audienceMemberId: null,
                  ...story,
                })),
              ),
          },
        } as never),
        Layer.setConfigProvider(config),
      ),
    ),
  );

  return { routes, submitted };
};

interface PostOptions {
  readonly path: string;
  readonly body: string;
  readonly authorization: string | null;
}

const withRoutes = <A, E>(
  options: FixtureOptions,
  body: (
    post: (request: PostOptions) => Effect.Effect<Response>,
    submitted: ReturnType<typeof routesFor>["submitted"],
  ) => Effect.Effect<A, E>,
) => {
  const { routes, submitted } = routesFor(options);

  return Effect.acquireUseRelease(
    Effect.sync(() => HttpLayerRouter.toWebHandler(routes, { disableLogger: true })),
    ({ handler }) =>
      body(
        ({ path, body: payload, authorization }) =>
          Effect.promise(() =>
            handler(
              new Request(`https://backend.internal${path}`, {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  ...(authorization === null ? {} : { authorization }),
                },
                body: payload,
              }),
            ),
          ),
        submitted,
      ),
    ({ dispose }) => Effect.promise(dispose),
  );
};

const CONFIGURED = { secret: SECRET, failure: null };

const AUTHORIZED = `Bearer ${SECRET}`;

describe("story collab internal routes", () => {
  it.effect("refuses callers without the service secret", () =>
    withRoutes(CONFIGURED, (post) =>
      Effect.gen(function* () {
        const body = JSON.stringify(WRITE_REQUEST);

        const missing = yield* post({ path: WRITE_PATH, body, authorization: null });
        const wrong = yield* post({ path: WRITE_PATH, body, authorization: "Bearer not-it" });
        const unprefixed = yield* post({ path: READ_PATH, body: "{}", authorization: SECRET });

        expect([missing.status, wrong.status, unprefixed.status]).toEqual([401, 401, 401]);
      }),
    ),
  );

  it.effect("answers unavailable while the service secret isn't configured", () =>
    Effect.gen(function* () {
      const body = JSON.stringify(WRITE_REQUEST);

      const missing = yield* withRoutes({ secret: null, failure: null }, (post) =>
        post({ path: WRITE_PATH, body, authorization: AUTHORIZED }),
      );
      const empty = yield* withRoutes({ secret: "", failure: null }, (post) =>
        post({ path: WRITE_PATH, body, authorization: "Bearer " }),
      );

      expect([missing.status, empty.status]).toEqual([503, 503]);
    }),
  );

  it.effect("rejects bodies that don't match the write and read contracts", () =>
    withRoutes(CONFIGURED, (post, submitted) =>
      Effect.gen(function* () {
        const notJson = yield* post({ path: WRITE_PATH, body: "{", authorization: AUTHORIZED });
        const noOps = yield* post({
          path: WRITE_PATH,
          body: JSON.stringify({ ...WRITE_REQUEST, ops: [] }),
          authorization: AUTHORIZED,
        });
        const extra = yield* post({
          path: READ_PATH,
          body: JSON.stringify({ gates: null, everything: true }),
          authorization: AUTHORIZED,
        });

        expect([notJson.status, noOps.status, extra.status]).toEqual([400, 400, 400]);
        expect(submitted).toEqual([]);
      }),
    ),
  );

  it.effect("submits writes through the owner router and returns the encoded result", () =>
    withRoutes(CONFIGURED, (post, submitted) =>
      Effect.gen(function* () {
        const response = yield* post({
          path: WRITE_PATH,
          body: JSON.stringify(WRITE_REQUEST),
          authorization: AUTHORIZED,
        });

        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(yield* Effect.promise(() => response.json())).toEqual(WRITE_RESULT);
        expect(submitted).toEqual([
          { storyId: STORY, command: { _tag: "SubmitWrite", request: WRITE_REQUEST } },
        ]);
      }),
    ),
  );

  it.effect("reads through the owner router", () =>
    withRoutes(CONFIGURED, (post) =>
      Effect.gen(function* () {
        const response = yield* post({
          path: READ_PATH,
          body: JSON.stringify({ gates: null }),
          authorization: AUTHORIZED,
        });

        expect(response.status).toBe(200);
        expect(yield* Effect.promise(() => response.json())).toEqual(READ_RESULT);
      }),
    ),
  );

  it.effect("refuses an ungateContent write; only the member gate command builds one", () =>
    withRoutes(CONFIGURED, (post, submitted) =>
      Effect.gen(function* () {
        const response = yield* post({
          path: WRITE_PATH,
          body: JSON.stringify({
            ...WRITE_REQUEST,
            ops: [{ _tag: "ungateContent", blockIds: ["b1"], ranges: [], gate: SOURCE_GATE }],
          }),
          authorization: AUTHORIZED,
        });

        expect(response.status).toBe(403);
        expect(submitted).toEqual([]);
      }),
    ),
  );

  it.effect("absorbs a story only under the gate its audience requires", () =>
    Effect.gen(function* () {
      const stories = [PRIVATE_SOURCE, WORKSPACE_TARGET];
      const send = (gate: string | null) =>
        withRoutes({ ...CONFIGURED, stories }, (post, submitted) =>
          Effect.map(
            post({ path: WRITE_PATH, body: absorbRequest(gate), authorization: AUTHORIZED }),
            (response) => ({ status: response.status, submitted: submitted.length }),
          ),
        );

      const ungated = yield* send(null);
      const otherGate = yield* send(circleStoryGate("team-other"));
      const sourceGate = yield* send(SOURCE_GATE);

      expect([ungated, otherGate, sourceGate]).toEqual([
        { status: 403, submitted: 0 },
        { status: 403, submitted: 0 },
        { status: 200, submitted: 1 },
      ]);
    }),
  );

  it.effect("absorbs between same-audience stories ungated, and never across workspaces", () =>
    Effect.gen(function* () {
      const sameAudienceTarget = { ...PRIVATE_SOURCE, id: STORY };
      const send = (stories: ReadonlyArray<StoryAudienceFixture>) =>
        withRoutes({ ...CONFIGURED, stories }, (post) =>
          Effect.map(
            post({ path: WRITE_PATH, body: absorbRequest(null), authorization: AUTHORIZED }),
            (response) => response.status,
          ),
        );

      const sameAudience = yield* send([PRIVATE_SOURCE, sameAudienceTarget]);
      const crossWorkspace = yield* send([
        { ...PRIVATE_SOURCE, organizationId: "org2" },
        sameAudienceTarget,
      ]);

      expect([sameAudience, crossWorkspace]).toEqual([200, 403]);
    }),
  );

  it.effect("maps owner failures to the statuses the worker client reads", () =>
    Effect.gen(function* () {
      const body = JSON.stringify(WRITE_REQUEST);

      const missing = yield* withRoutes(
        { secret: SECRET, failure: new StoryNotFoundError({ storyId: STORY }) },
        (post) => post({ path: WRITE_PATH, body, authorization: AUTHORIZED }),
      );
      const unavailable = yield* withRoutes(
        {
          secret: SECRET,
          failure: new StoryOwnerUnavailableError({ storyId: STORY, reason: "timeout" }),
        },
        (post) => post({ path: READ_PATH, body: '{"gates":null}', authorization: AUTHORIZED }),
      );

      expect([missing.status, unavailable.status]).toEqual([404, 503]);
    }),
  );
});
