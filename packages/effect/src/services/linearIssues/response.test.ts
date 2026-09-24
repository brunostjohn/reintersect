import type { LinearIssueFields } from "./response";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { readLinearIssueDetails } from "./response";

const BASE_ISSUE = {
  identifier: "REI-123",
  previousIdentifiers: [],
  url: "https://linear.app/reintersect/issue/REI-123/demo",
  title: "Demo issue",
  description: "Description",
  priorityLabel: "High",
  priority: 2 as const,
  updatedAt: "2026-09-10T12:00:00.000Z",
  archivedAt: null,
  trashed: false,
  state: { id: "state1", name: "In Progress", type: "started", color: "#abcdef" },
  assignee: { id: "linked_linear_user", name: "Alex" },
  project: null,
  team: { name: "Reintersect" },
};

const read = (issue: unknown) =>
  readLinearIssueDetails({
    response: {
      data: {
        organization: { id: "linear_org_1" },
        issue: issue as typeof LinearIssueFields.Type,
      },
    },
    accountExternalId: "linear_org_1",
    target: { provider: "linear", identifier: "REI-123" },
  });

describe("readLinearIssueDetails", () => {
  it.effect("leaves the planning fields empty when Linear omits them", () =>
    Effect.gen(function* () {
      const details = yield* read(BASE_ISSUE);

      expect(details).toMatchObject({
        createdAt: null,
        archivedAt: null,
        trashed: false,
        estimate: null,
        dueDate: null,
        parentIdentifier: null,
        previousIdentifiers: [],
        projectId: null,
        projectUrl: null,
        cycle: null,
        labels: [],
        assigneeId: "linked_linear_user",
        creatorId: null,
        creatorName: null,
        creatorAvatarUrl: null,
      });
    }),
  );

  it.effect("reads the creator Linear names on the issue", () =>
    Effect.gen(function* () {
      const details = yield* read({
        ...BASE_ISSUE,
        creator: { id: "user_2", name: "Bruno St John", avatarUrl: "https://linear.app/u2.png" },
      });
      const anonymous = yield* read({ ...BASE_ISSUE, creator: { id: "user_2", name: "Bruno" } });

      expect(details).toMatchObject({
        creatorId: "user_2",
        creatorName: "Bruno St John",
        creatorAvatarUrl: "https://linear.app/u2.png",
      });
      expect(anonymous).toMatchObject({ creatorName: "Bruno", creatorAvatarUrl: null });
    }),
  );

  it.effect("normalizes timestamps, dates, labels and the moved identifier history", () =>
    Effect.gen(function* () {
      const details = yield* read({
        ...BASE_ISSUE,
        previousIdentifiers: ["OLD-9"],
        createdAt: "2026-09-01T08:00:00Z",
        archivedAt: "2026-09-09T08:00:00Z",
        trashed: true,
        estimate: 5,
        dueDate: "2026-10-01",
        parent: { identifier: "REI-100" },
        project: {
          id: "project_1",
          name: "Wave one",
          url: "https://linear.app/reintersect/project/p1",
        },
        cycle: {
          id: "cycle_1",
          name: "Cycle 12",
          number: 12,
          startsAt: "2026-09-01T00:00:00Z",
          endsAt: "2026-09-15T00:00:00Z",
        },
        labels: { nodes: [{ id: "label_1", name: "bug", color: "#eb5757" }] },
      });

      expect(details).toMatchObject({
        createdAt: "2026-09-01T08:00:00.000Z",
        archivedAt: "2026-09-09T08:00:00.000Z",
        trashed: true,
        estimate: 5,
        dueDate: "2026-10-01",
        parentIdentifier: "REI-100",
        previousIdentifiers: ["OLD-9"],
        projectId: "project_1",
        projectUrl: "https://linear.app/reintersect/project/p1",
        cycle: {
          id: "cycle_1",
          name: "Cycle 12",
          number: 12,
          startsAt: "2026-09-01T00:00:00.000Z",
          endsAt: "2026-09-15T00:00:00.000Z",
        },
        labels: [{ id: "label_1", name: "bug", color: "#eb5757" }],
      });
    }),
  );

  it.effect("drops unusable planning values instead of failing the read", () =>
    Effect.gen(function* () {
      const details = yield* read({
        ...BASE_ISSUE,
        createdAt: "not a timestamp",
        estimate: -3,
        dueDate: "never",
        cycle: {
          id: "cycle_1",
          name: null,
          number: 1.5,
          startsAt: null,
          endsAt: null,
        },
        labels: {
          nodes: [
            { id: "", name: "dropped", color: null },
            { id: "label_2", name: "chore", color: "chartreuse" },
          ],
        },
      });

      expect(details).toMatchObject({
        createdAt: null,
        estimate: null,
        dueDate: null,
        cycle: null,
        labels: [{ id: "label_2", name: "chore", color: null }],
      });
    }),
  );

  it.effect("bounds oversized provider strings and label counts", () =>
    Effect.gen(function* () {
      const details = yield* read({
        ...BASE_ISSUE,
        parent: { identifier: "P".repeat(400) },
        labels: {
          nodes: Array.from({ length: 60 }, (_, index) => ({
            id: `label_${index}`,
            name: "n".repeat(400),
            color: null,
          })),
        },
      });

      expect(details.parentIdentifier).toHaveLength(256);
      expect(details.labels).toHaveLength(50);
      expect(details.labels?.[0]?.name).toHaveLength(256);
    }),
  );
});
