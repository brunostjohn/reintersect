import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import {
  connectViewReferenceKey,
  parseConnectorResourceUrl,
  snapshotOfReferenceDetails,
} from "@reintersect/effect/schema";
import { Effect, HashMap, Option } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { loadViewRecords } from "./viewRecords";

const TestLayer = createServerTestLayer({ seed: true });

const pullRequest = (repo: string, number: number) =>
  ({
    provider: "github",
    kind: "pull_request",
    owner: "acme",
    repo,
    identifier: `acme/${repo}#${number}`,
    url: `https://github.com/acme/${repo}/pull/${number}`,
    title: `Cap the memory window ${number}`,
    description: "The extraction window now stops at 60000 characters.",
    number,
    state: "open",
    draft: false,
    author: "brunostjohn",
    baseBranch: "dev",
    headBranch: "memory-window",
    additions: 30,
    deletions: 2,
    changedFiles: 3,
    checks: null,
    updatedAt: "2026-09-21T00:00:00Z",
    createdAt: "2026-09-20T00:00:00Z",
    mergedAt: null,
    closedAt: null,
    labels: [],
    requestedReviewers: [],
    reviewDecision: null,
    reviewers: [],
    mergeableState: null,
    milestone: null,
    headSha: null,
    commentCount: 0,
    authorAvatarUrl: null,
  }) satisfies ExternalReferenceDetails;

const attrsOf = (details: ReturnType<typeof pullRequest>): ExternalReferenceAttrs => ({
  provider: "github",
  identifier: details.identifier,
  url: details.url,
  title: details.title,
});

interface SeedRecordOptions {
  readonly details: ReturnType<typeof pullRequest>;
  readonly restricted?: boolean;
  readonly goneAt?: Date;
}

const seedRecord = Effect.fn(function* ({ details, restricted, goneAt }: SeedRecordOptions) {
  const db = yield* PrismaService;

  const link = yield* parseConnectorResourceUrl(details.url);

  yield* db.connectorResource.create({
    data: {
      id: createId(),
      organizationId: REINTERSECT_ORG_ID,
      provider: link.provider,
      externalRef: link.externalRef,
      ...snapshotOfReferenceDetails(details),
      syncedAt: new Date(),
      restricted,
      goneAt,
    },
  });
});

describe("loadViewRecords", () => {
  it.effect("returns the public part of the synced GitHub record and leaves out the rest", () =>
    Effect.gen(function* () {
      const repo = `repo-${createId()}`;
      const open = pullRequest(repo, 1);
      const restricted = pullRequest(repo, 2);
      const gone = pullRequest(repo, 3);
      const unsynced = pullRequest(repo, 4);

      yield* seedRecord({ details: open });
      yield* seedRecord({ details: restricted, restricted: true });
      yield* seedRecord({ details: gone, goneAt: new Date() });

      const records = yield* loadViewRecords({
        orgId: REINTERSECT_ORG_ID,
        references: [
          attrsOf(open),
          attrsOf(restricted),
          attrsOf(gone),
          attrsOf(unsynced),
          {
            provider: "web",
            identifier: "https://example.com/launch",
            url: "https://example.com/launch",
            title: null,
          },
        ],
      });

      expect(HashMap.size(records)).toBe(1);
      expect(
        Option.getOrThrow(
          HashMap.get(
            records,
            connectViewReferenceKey({ provider: "github", identifier: open.identifier }),
          ),
        ),
      ).toMatchObject({
        details: {
          provider: "github",
          kind: "pull_request",
          number: open.number,
          state: "open",
          headBranch: "memory-window",
          description: null,
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("skips the database when nothing on the page is GitHub or Linear", () =>
    Effect.gen(function* () {
      const records = yield* loadViewRecords({ orgId: REINTERSECT_ORG_ID, references: [] });

      expect(HashMap.size(records)).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );
});
