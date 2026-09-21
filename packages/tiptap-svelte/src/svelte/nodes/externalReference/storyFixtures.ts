import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "./types";
import {
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
  LinearAccountRequired,
  LinearAccountWorkspaceMismatch,
} from "@reintersect/effect/schema";

export type LinearReferenceStoryMode =
  | "loading"
  | "error"
  | "empty"
  | "populated"
  | "mismatch"
  | "accountRequired"
  | "cooldown"
  | "cachedCooldown";

export const LINEAR_STORY_ISSUE: ExternalReferenceDetails = {
  provider: "linear",
  identifier: "DEMO-123",
  url: "https://linear.app/example/issue/DEMO-123",
  title: "Keep the mobile composer draft when switching conversations",
  description:
    "Preserve the draft and attachments while moving between conversations.\n\n- Keep the cursor position\n- Restore the selected reply target",
  status: "In Progress",
  statusType: "started",
  statusColor: "#f2994a",
  assignee: "Jordan Lee",
  priority: "High",
  priorityValue: 2,
  project: "Mobile reliability",
  teamName: "Product",
  updatedAt: "2026-09-19T12:00:00.000Z",
};

export const createLinearStoryAdapter = (mode: LinearReferenceStoryMode) => {
  const retryAt = Date.now() + 30_000;
  const readIssue = () => {
    if (mode === "loading") return new Promise<ExternalReferenceDetails>(() => undefined);
    if (mode === "error")
      return Promise.reject(new ExternalReferenceUnavailable({ message: "Fixture unavailable" }));
    if (mode === "empty")
      return Promise.reject(new ExternalReferenceNotFound({ message: "Fixture unavailable" }));
    if (mode === "mismatch")
      return Promise.reject(
        new LinearAccountWorkspaceMismatch({ message: "Fixture account mismatch" }),
      );
    if (mode === "accountRequired")
      return Promise.reject(new LinearAccountRequired({ message: "Fixture account required" }));
    if ((mode === "cooldown" || mode === "cachedCooldown") && Date.now() < retryAt) {
      return Promise.reject(
        new ExternalReferenceRateLimited({ message: "Fixture rate limit", retryAt }),
      );
    }

    return Promise.resolve(LINEAR_STORY_ISSUE);
  };
  const adapter: ExternalReferenceAdapter = {
    scopeKey: () => `storybook-linear-${mode}`,
    linearAccountSettingsHref: "#personal-connectors",
    linearWorkspaceSettingsHref: "#workspace-connectors",
    queryOptions: () => ({
      queryKey: ["storybook-linear-issue", mode],
      queryFn: readIssue,
      initialData: mode === "cachedCooldown" ? LINEAR_STORY_ISSUE : undefined,
      retry: false,
      gcTime: 0,
    }),
    searchQueryOptions: (query, filter = "all") => ({
      queryKey: ["storybook-linear-search", mode, query, filter],
      queryFn: async () => ({
        issues: mode === "empty" ? [] : [await readIssue()],
        nextCursor: null,
      }),
      initialData:
        mode === "cachedCooldown"
          ? {
              issues: [LINEAR_STORY_ISSUE],
              nextCursor: null,
            }
          : undefined,
      retry: false,
      gcTime: 0,
    }),
    resolve: readIssue,
  };

  return adapter;
};
