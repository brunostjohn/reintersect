import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { SearchResultSchema, SearchStatusEntrySchema } from "#ai/schema";
import {
  annotateSearchResult,
  buildToolkitAuthTypes,
  isGuardedGithubMutation,
  routeMultiExecute,
  stripItemAuth,
} from "./routing";

const connected = (slug: string) => ({
  name: slug,
  slug,
  isNoAuth: false,
  connection: { isActive: true },
});

const AUTH_TYPES = buildToolkitAuthTypes(
  [connected("github"), connected("notion")],
  [connected("github"), connected("posthog")],
);

describe("buildToolkitAuthTypes", () => {
  it("classifies personal, workspace, and dual connections", () => {
    expect(AUTH_TYPES.get("github")).toBe("both");
    expect(AUTH_TYPES.get("notion")).toBe("user");
    expect(AUTH_TYPES.get("posthog")).toBe("workspace");
  });

  it("ignores inactive and no-auth toolkits", () => {
    const map = buildToolkitAuthTypes(
      [
        { name: "Weather", slug: "weather", isNoAuth: true, connection: { isActive: true } },
        { name: "Linear", slug: "linear", isNoAuth: false, connection: { isActive: false } },
      ],
      [],
    );

    expect(map.size).toBe(0);
  });
});

describe("routeMultiExecute toolkit matching", () => {
  it("matches the longest known toolkit prefix", () => {
    const map = buildToolkitAuthTypes([connected("google")], [connected("googlesheets")]);

    const route = routeMultiExecute([{ tool_slug: "GOOGLESHEETS_APPEND_ROW", arguments: {} }], map);

    expect(route).toStrictEqual({ kind: "workspace" });
  });
});

describe("routeMultiExecute", () => {
  it("routes Linear issue reads through the connected workspace", () => {
    const authTypes = buildToolkitAuthTypes([connected("notion")], [connected("linear")]);

    expect(
      routeMultiExecute(
        [{ tool_slug: "LINEAR_GET_ISSUE", arguments: { id: "REI-123" } }],
        authTypes,
      ),
    ).toStrictEqual({ kind: "workspace" });
  });

  it("requires an explicit workspace choice when Linear has both connection types", () => {
    const authTypes = buildToolkitAuthTypes([connected("linear")], [connected("linear")]);

    expect(routeMultiExecute([{ tool_slug: "LINEAR_GET_ISSUE" }], authTypes).kind).toBe("reject");
    expect(
      routeMultiExecute(
        [{ tool_slug: "LINEAR_GET_ISSUE", auth: "workspace", arguments: { id: "REI-123" } }],
        authTypes,
      ),
    ).toStrictEqual({ kind: "workspace" });
  });

  it("routes workspace-only toolkits to the workspace session without an auth arg", () => {
    const route = routeMultiExecute(
      [{ tool_slug: "POSTHOG_LIST_INSIGHTS", arguments: {} }],
      AUTH_TYPES,
    );

    expect(route).toStrictEqual({ kind: "workspace" });
  });

  it("routes unknown and personal toolkits to the personal session", () => {
    const route = routeMultiExecute(
      [
        { tool_slug: "NOTION_SEARCH", arguments: {} },
        { tool_slug: "SOMETHING_ELSE", arguments: {} },
      ],
      AUTH_TYPES,
    );

    expect(route).toStrictEqual({ kind: "personal" });
  });

  it("rejects a dual-connected toolkit when no auth is supplied", () => {
    const route = routeMultiExecute([{ tool_slug: "GITHUB_CREATE_ISSUE" }], AUTH_TYPES);

    expect(route.kind).toBe("reject");
    expect(route.kind === "reject" ? route.message : "").toContain(
      'auth: "user" or auth: "workspace"',
    );
  });

  it("honours an explicit auth on a dual-connected toolkit", () => {
    expect(
      routeMultiExecute([{ tool_slug: "GITHUB_CREATE_ISSUE", auth: "workspace" }], AUTH_TYPES),
    ).toStrictEqual({ kind: "workspace" });
    expect(
      routeMultiExecute([{ tool_slug: "GITHUB_CREATE_ISSUE", auth: "user" }], AUTH_TYPES),
    ).toStrictEqual({ kind: "personal" });
  });

  it("rejects auth workspace for a toolkit with no workspace connection", () => {
    const route = routeMultiExecute(
      [{ tool_slug: "NOTION_SEARCH", auth: "workspace" }],
      AUTH_TYPES,
    );

    expect(route.kind).toBe("reject");
  });

  it("rejects calls that mix personal and workspace targets", () => {
    const route = routeMultiExecute(
      [{ tool_slug: "NOTION_SEARCH" }, { tool_slug: "POSTHOG_LIST_INSIGHTS" }],
      AUTH_TYPES,
    );

    expect(route.kind).toBe("reject");
    expect(route.kind === "reject" ? route.message : "").toContain("Split it");
  });

  it("rejects an invalid auth value before anything executes", () => {
    const route = routeMultiExecute([{ tool_slug: "NOTION_SEARCH", auth: "org" }], AUTH_TYPES);

    expect(route.kind).toBe("reject");
  });
});

describe("stripItemAuth", () => {
  it("removes only the auth key", () => {
    expect(stripItemAuth([{ tool_slug: "A", auth: "user", arguments: { x: 1 } }])).toStrictEqual([
      { tool_slug: "A", arguments: { x: 1 } },
    ]);
  });
});

describe("annotateSearchResult", () => {
  const searchResult = {
    successful: true,
    error: null,
    data: {
      toolkit_connection_statuses: [
        {
          toolkit: "github",
          has_active_connection: true,
          status_message: "Connected.",
        },
        {
          toolkit: "posthog",
          has_active_connection: false,
          status_message: "Not connected.",
        },
        {
          toolkit: "slack",
          has_active_connection: false,
          status_message: "Not connected.",
        },
        {
          toolkit: "composio_search",
          has_active_connection: false,
          status_message: "Ready.",
        },
      ],
      next_steps_guidance: [],
    },
  };

  const decodeSearchResult = Schema.decodeUnknownSync(SearchResultSchema);
  const decodeStatusEntry = Schema.decodeUnknownSync(SearchStatusEntrySchema);

  it("marks workspace-only toolkits connected and explains the auth arg", () => {
    const annotated = decodeSearchResult(annotateSearchResult(searchResult, AUTH_TYPES));

    const [github, posthog, slack, webSearch] = annotated.data.toolkit_connection_statuses.map(
      (entry) => decodeStatusEntry(entry),
    );

    expect(github?.auth_type).toBe("both");
    expect(String(github?.status_message)).toContain('auth: "user" or auth: "workspace"');
    expect(posthog?.auth_type).toBe("workspace");
    expect(posthog?.has_active_connection).toBe(true);
    expect(slack?.auth_type).toBeUndefined();
    expect(webSearch?.toolkit).toBe("web_search");
    expect(webSearch?.auth_type).toBeUndefined();
  });

  it("uses the public web-search slug in connected status guidance", () => {
    const authTypes = new Map([["composio_search", "workspace" as const]]);
    const annotated = decodeSearchResult(annotateSearchResult(searchResult, authTypes));
    const webSearch = decodeStatusEntry(annotated.data.toolkit_connection_statuses[3]);

    expect(webSearch?.toolkit).toBe("web_search");
    expect(webSearch?.status_message).toContain('"web_search"');
    expect(webSearch?.status_message).not.toMatch(/composio/iu);
  });

  it("returns non-search shapes untouched", () => {
    expect(annotateSearchResult(null, AUTH_TYPES)).toBeNull();
    expect(annotateSearchResult({ data: null }, AUTH_TYPES)).toStrictEqual({ data: null });
  });
});

const UNGUARDED_SLUGS = [
  "GITHUB_DOWNLOAD_JOB_LOGS_FOR_A_WORKFLOW_RUN",
  "GITHUB_DOWNLOAD_WORKFLOW_RUN_LOGS",
  "GITHUB_DOWNLOAD_AN_ARTIFACT",
  "GITHUB_GET_A_WORKFLOW_RUN",
  "GITHUB_LIST_JOBS_FOR_A_WORKFLOW_RUN",
  "GITHUB_EXPORT_SBOM_FOR_REPO",
  "GITHUB_GENERATE_RELEASE_NOTES",
  "GITHUB_CREATE_AN_ISSUE_COMMENT",
  "GITHUB_CREATE_A_REPLY_FOR_A_REVIEW_COMMENT",
  "GITHUB_CREATE_A_REVIEW_COMMENT_FOR_A_PULL_REQUEST",
  "GITHUB_CREATE_A_REVIEW_FOR_A_PULL_REQUEST",
  "GITHUB_DISMISS_A_REVIEW_FOR_A_PULL_REQUEST",
  "GITHUB_REQUEST_REVIEWERS_FOR_A_PULL_REQUEST",
  "GITHUB_ADD_LABELS_TO_AN_ISSUE",
  "GITHUB_ADD_ASSIGNEES_TO_AN_ISSUE",
  "GITHUB_CREATE_AN_ISSUE",
  "GITHUB_CLOSE_ISSUE",
  "GITHUB_CREATE_A_MILESTONE",
  "GITHUB_CREATE_REACTION_FOR_AN_ISSUE",
  "GITHUB_RE_RUN_FAILED_JOBS_FROM_A_WORKFLOW_RUN",
  "GITHUB_RE_RUN_A_JOB_FROM_A_WORKFLOW_RUN",
  "GITHUB_CANCEL_A_WORKFLOW_RUN",
  "GITHUB_CANCEL_WORKFLOW_RUN",
  "GITHUB_UPDATE_AN_ISSUE_COMMENT",
  "GITHUB_UPDATE_A_REVIEW_COMMENT_FOR_A_PULL_REQUEST",
  "GITHUB_SUBMIT_A_REVIEW_FOR_A_PULL_REQUEST",
  "GITHUB_REMOVE_REQUESTED_REVIEWERS_FROM_A_PULL_REQUEST",
  "GITHUB_REMOVE_A_LABEL_FROM_AN_ISSUE",
  "GITHUB_SET_LABELS_FOR_AN_ISSUE",
  "GITHUB_UPDATE_AN_ISSUE",
  "GITHUB_LOCK_AN_ISSUE",
  "GITHUB_CREATE_A_COMMIT_COMMENT",
  "GITHUB_CREATE_A_DISCUSSION_COMMENT",
  "github_download_job_logs_for_a_workflow_run",
  "LINEAR_CREATE_ISSUE",
];

const GUARDED_SLUGS = [
  "GITHUB_CREATE_A_PULL_REQUEST",
  "GITHUB_UPDATE_A_PULL_REQUEST",
  "GITHUB_MERGE_A_PULL_REQUEST",
  "GITHUB_CLOSE_PULL_REQUEST",
  "GITHUB_CONVERT_PULL_REQUEST_TO_DRAFT",
  "GITHUB_CREATE_A_COMMIT",
  "GITHUB_CREATE_OR_UPDATE_FILE_CONTENTS",
  "GITHUB_COMMIT_MULTIPLE_FILES",
  "GITHUB_CREATE_A_REFERENCE",
  "GITHUB_CREATE_BRANCH",
  "GITHUB_DELETE_ISSUE_COMMENT",
  "GITHUB_DELETE_A_REVIEW_COMMENT_FOR_A_PULL_REQUEST",
  "GITHUB_DELETE_LABEL",
  "GITHUB_CREATE_A_REPOSITORY_RULESET",
  "GITHUB_CREATE_OR_UPDATE_A_REPOSITORY_SECRET",
  "GITHUB_CREATE_A_REPOSITORY_WEBHOOK",
  "GITHUB_CREATE_A_DEPLOY_KEY",
  "GITHUB_APPROVE_WORKFLOW_RUN_FOR_FORK_PULL_REQUEST",
  "GITHUB_FORCE_CANCEL_WORKFLOW_RUN",
  "GITHUB_CREATE_ISSUE_TYPE",
  "GITHUB_ADD_STATUS_CHECK_CONTEXTS",
  "GITHUB_CREATE_A_CHECK_RUN",
  "GITHUB_UPDATE_PULL_REQUEST_REVIEW_PROTECTION",
  "GITHUB_SET_REVIEW_ENFORCEMENT",
  "GITHUB_ADD_ORG_RUNNER_LABELS",
  "GITHUB_ADD_RUNNER_LABELS",
  "GITHUB_CLEAR_SELF_HOSTED_RUNNER_ORG_LABELS",
  "GITHUB_REVIEW_USER_PERMISSION_FOR_ORGANIZATION",
  "GITHUB_CREATE_A_LABEL",
  "GITHUB_UPDATE_A_LABEL",
  "GITHUB_ADD_A_REPOSITORY_COLLABORATOR",
  "GITHUB_CREATE_A_WORKFLOW_DISPATCH_EVENT",
  "GITHUB_REQUEST_REVIEWERS_FOR_A_PULL_REQUEST_EXTRA",
];

describe("isGuardedGithubMutation", () => {
  it.each(UNGUARDED_SLUGS)("leaves %s available to connected apps", (slug) => {
    expect(isGuardedGithubMutation(slug)).toBe(false);
  });

  it.each(GUARDED_SLUGS)("guards %s", (slug) => {
    expect(isGuardedGithubMutation(slug)).toBe(true);
  });

  it("leaves an empty or missing slug available", () => {
    expect(isGuardedGithubMutation("")).toBe(false);
    expect(isGuardedGithubMutation()).toBe(false);
  });
});
