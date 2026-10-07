import type { PushedCommit } from "./codingWorkspacePushTypes";
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { assertAttributed, pushDecision } from "./codingWorkspacePushChecks";

const AGENT = {
  name: "Reintersect Agent",
  email: "515151+reintersect-dev[bot]@users.noreply.github.com",
};
const ADA = { name: "Ada Lovelace", email: "ada@example.com" };
const AGENT_TRAILER = `Co-authored-by: ${AGENT.name} <${AGENT.email}>`;

const attribution = { agent: AGENT, participants: [ADA, AGENT] };
const carried = HashSet.empty<string>();

const commit = (overrides: Partial<PushedCommit> = {}): PushedCommit => ({
  sha: "1111111111111111111111111111111111111111",
  parents: ["0000000000000000000000000000000000000000"],
  message: `fix(agent): keep output visible\n\n${AGENT_TRAILER}`,
  author: { ...ADA, date: "2026-10-06T10:00:00Z" },
  committer: { ...AGENT, date: "2026-10-06T10:00:01Z" },
  ...overrides,
});

describe("pushDecision", () => {
  const decide = (
    remoteHead: string | undefined,
    options: { readonly ancestor?: boolean; readonly published?: string | null } = {},
  ) =>
    pushDecision({
      head: "head-sha",
      remoteHead: Option.fromNullable(remoteHead),
      remoteHeadIsAncestor: options.ancestor ?? false,
      publishedHeadSha: options.published ?? null,
    });

  it("creates a branch GitHub doesn't have with an empty lease", () => {
    expect(decide(undefined)).toStrictEqual({ _tag: "Push", expected: "", adopted: false });
  });

  it("does nothing when GitHub already has the local head", () => {
    expect(decide("head-sha", { published: "older-sha" })).toStrictEqual({ _tag: "UpToDate" });
  });

  it("force-pushes over its own last publication with that publication as the lease", () => {
    expect(decide("published-sha", { published: "published-sha" })).toStrictEqual({
      _tag: "Push",
      expected: "published-sha",
      adopted: false,
    });
  });

  it("adopts a moved branch whose tip the local head builds on", () => {
    expect(decide("moved-sha", { ancestor: true, published: "published-sha" })).toStrictEqual({
      _tag: "Push",
      expected: "moved-sha",
      adopted: true,
    });
  });

  it("refuses a moved branch the local head doesn't build on", () => {
    expect(decide("moved-sha", { ancestor: false, published: "published-sha" })).toStrictEqual({
      _tag: "Moved",
      remoteHead: "moved-sha",
    });
    expect(decide("moved-sha", { ancestor: false, published: null })).toStrictEqual({
      _tag: "Moved",
      remoteHead: "moved-sha",
    });
  });
});

describe("assertAttributed", () => {
  it.effect("accepts member-authored commits the agent committed with its trailer", () =>
    assertAttributed({
      commits: [commit(), commit({ sha: "2".repeat(40) })],
      attribution,
      carried,
    }),
  );

  it.effect("rejects a commit the agent authored in the shell", () =>
    Effect.gen(function* () {
      const error = yield* assertAttributed({
        commits: [commit({ author: { ...AGENT, date: "2026-10-06T10:00:00Z" } })],
        attribution,
        carried,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "COMMIT_ATTRIBUTION_MISSING",
        message: "A commit on this branch isn't attributed the way Reintersect publishes work.",
      });
      expect(error.context).toContain(
        `the author is ${AGENT.name} <${AGENT.email}>, not a member of this conversation`,
      );
      expect(error.suggestedRecovery).toContain("CommitChanges");
    }),
  );

  it.effect("rejects a commit without the agent trailer or with a human committer", () =>
    Effect.gen(function* () {
      const error = yield* assertAttributed({
        commits: [
          commit({ sha: "a".repeat(40), message: "fix(agent): skip the trailer" }),
          commit({
            sha: "b".repeat(40),
            committer: { ...ADA, date: "2026-10-06T10:00:01Z" },
          }),
        ],
        attribution,
        carried,
      }).pipe(Effect.flip);

      expect(error.message).toBe(
        "2 commits on this branch aren't attributed the way Reintersect publishes work.",
      );
      expect(error.context).toContain(
        `aaaaaaaaaaaa "fix(agent): skip the trailer": it has no "${AGENT_TRAILER}" trailer`,
      );
      expect(error.context).toContain(
        `bbbbbbbbbbbb "fix(agent): keep output visible": the committer is ${ADA.name} <${ADA.email}>, not ${AGENT.name}`,
      );
    }),
  );

  it.effect("lists the first ten problems and counts the rest", () =>
    Effect.gen(function* () {
      const error = yield* assertAttributed({
        commits: Array.from({ length: 12 }, (_, index) =>
          commit({ sha: `${index}`.padStart(40, "0"), message: `fix(agent): change ${index}` }),
        ),
        attribution,
        carried,
      }).pipe(Effect.flip);

      expect(error.context?.split("\n")).toHaveLength(11);
      expect(error.context).toContain("2 more commits have the same problem.");
    }),
  );

  it.effect("lets a rebased teammate's commit keep its author but still checks the rest", () =>
    Effect.gen(function* () {
      const teammate = {
        name: "Grace Hopper",
        email: "grace@example.com",
        date: "2026-10-06T10:00:00Z",
      };
      const rebased = commit({ sha: "c".repeat(40), author: teammate });
      const unmarked = commit({
        sha: "d".repeat(40),
        author: teammate,
        message: "fix(agent): rebased without the trailer",
      });

      yield* assertAttributed({
        commits: [rebased],
        attribution,
        carried: HashSet.make(rebased.sha),
      });

      const error = yield* assertAttributed({
        commits: [unmarked],
        attribution,
        carried: HashSet.make(unmarked.sha),
      }).pipe(Effect.flip);

      expect(error.context).toContain("trailer");
      expect(error.context).not.toContain("not a member of this conversation");
      expect(error.suggestedRecovery).toContain("Never change the author");
    }),
  );
});
