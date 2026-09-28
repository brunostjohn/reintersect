import { describe, expect, it } from "@effect/vitest";
import { Cause, Option } from "effect";
import {
  actionEffect,
  actionTarget,
  failureCategoryOf,
  memoryFailureCategory,
  memoryResultOutcome,
  multiExecuteOutcomes,
  toolkitOfSlug,
} from "./actionClassification";

const ISSUE_URL = "https://linear.app/acme/issue/ENG-1";

describe("actionEffect", () => {
  it("treats read verbs as reads", () => {
    expect(actionEffect("LINEAR_LIST_ISSUES")).toBe("read");
    expect(actionEffect("GITHUB_GET_A_REPOSITORY")).toBe("read");
    expect(actionEffect("NOTION_SEARCH")).toBe("read");
    expect(actionEffect("JIRA_FETCH_BULK_ISSUES")).toBe("read");
    expect(actionEffect("SLACK_FIND_USERS")).toBe("read");
    expect(actionEffect("GMAIL_READ_THREAD")).toBe("read");
    expect(actionEffect("HUBSPOT_RETRIEVE_CONTACT")).toBe("read");
    expect(actionEffect("SUPABASE_QUERY")).toBe("read");
  });

  it("treats everything else, including unknown slugs, as writes", () => {
    expect(actionEffect("LINEAR_CREATE_ISSUE")).toBe("write");
    expect(actionEffect("SLACK_SENDS_A_MESSAGE")).toBe("write");
    expect(actionEffect("GITHUB_DELETE_A_REPOSITORY")).toBe("write");
    expect(actionEffect("LINEAR_GETTER_ISSUE")).toBe("write");
    expect(actionEffect("SOMETHING")).toBe("write");
    expect(actionEffect("")).toBe("write");
  });
});

describe("toolkitOfSlug", () => {
  it("takes the lowercased toolkit prefix", () => {
    expect(toolkitOfSlug("LINEAR_CREATE_ISSUE")).toBe("linear");
    expect(toolkitOfSlug("GOOGLECALENDAR_EVENTS_LIST")).toBe("googlecalendar");
    expect(toolkitOfSlug("NOTION")).toBe("notion");
  });
});

describe("actionTarget", () => {
  it("reads the url and identifier from the top level", () => {
    expect(actionTarget({ url: ISSUE_URL, identifier: "ENG-1", title: "Private title" })).toEqual({
      targetUrl: Option.some(ISSUE_URL),
      targetRef: Option.some("ENG-1"),
    });
  });

  it("reads one level down inside data and turns numbers into refs", () => {
    expect(
      actionTarget({
        successful: true,
        data: { html_url: "https://github.com/acme/app/issues/7", number: 7, body: "Secret" },
      }),
    ).toEqual({
      targetUrl: Option.some("https://github.com/acme/app/issues/7"),
      targetRef: Option.some("7"),
    });
  });

  it("prefers the top level and follows the field order", () => {
    expect(
      actionTarget({
        permalink: "https://acme.slack.com/archives/C1/p1",
        key: "top-key",
        data: { url: "https://example.com/nested", id: "nested-id" },
      }),
    ).toEqual({
      targetUrl: Option.some("https://acme.slack.com/archives/C1/p1"),
      targetRef: Option.some("top-key"),
    });
  });

  it("returns only the two target fields and nothing else from the result", () => {
    const target = actionTarget({
      url: "javascript:alert(1)",
      web_url: "https://gitlab.com/acme/app/-/issues/3",
      id: "  ",
      identifier: "APP-3",
      title: "Private title",
      description: "Private body",
    });

    expect(Object.keys(target).sort()).toEqual(["targetRef", "targetUrl"]);
    expect(target).toEqual({
      targetUrl: Option.some("https://gitlab.com/acme/app/-/issues/3"),
      targetRef: Option.some("APP-3"),
    });
    expect(JSON.stringify(target)).not.toContain("Private");
  });

  it("finds nothing in results without targets", () => {
    expect(actionTarget("done")).toEqual({ targetUrl: Option.none(), targetRef: Option.none() });
    expect(actionTarget({ data: [1, 2] })).toEqual({
      targetUrl: Option.none(),
      targetRef: Option.none(),
    });
  });
});

describe("failureCategoryOf", () => {
  it("maps missing connections", () => {
    expect(failureCategoryOf("No active connection found for toolkit linear")).toBe(
      "not_connected",
    );
    expect(failureCategoryOf({ _tag: "ComposioConnectedAccountNotFoundError" })).toBe(
      "not_connected",
    );
    expect(failureCategoryOf({ error: { message: "401 Unauthorized" } })).toBe("not_connected");
  });

  it("maps permission errors", () => {
    expect(failureCategoryOf({ error: "Resource not accessible", status: 403 })).toBe(
      "no_permission",
    );
    expect(failureCategoryOf(new Error("You do not have permission to create issues"))).toBe(
      "no_permission",
    );
  });

  it("maps rejected requests", () => {
    expect(failureCategoryOf({ error: "Validation failed: title is required" })).toBe("rejected");
    expect(failureCategoryOf({ status_code: 422 })).toBe("rejected");
  });

  it("maps timeouts", () => {
    expect(failureCategoryOf(new Cause.TimeoutException())).toBe("timeout");
    expect(failureCategoryOf("Request timed out")).toBe("timeout");
  });

  it("maps anything unrecognised to unknown", () => {
    expect(failureCategoryOf({ error: "Something odd happened" })).toBe("unknown");
    expect(failureCategoryOf(null)).toBe("unknown");
    expect(failureCategoryOf(42)).toBe("unknown");
  });
});

describe("multiExecuteOutcomes", () => {
  const items = ["LINEAR_CREATE_ISSUE", "LINEAR_LIST_ISSUES", "LINEAR_UPDATE_ISSUE"];

  it("reads each item's result by index", () => {
    const outcomes = multiExecuteOutcomes(
      {
        successful: true,
        error: null,
        data: {
          results: [
            {
              index: 1,
              error: "403 Forbidden",
              response: { successful: false, data: {} },
            },
            {
              index: 0,
              error: null,
              response: { successful: true, error: null, data: { url: ISSUE_URL, id: "i-1" } },
            },
          ],
        },
      },
      items,
    );

    expect(outcomes.map(({ item }) => item)).toEqual(items);
    expect(outcomes[0]?.outcome).toEqual(
      Option.some({
        status: "succeeded",
        targetUrl: Option.some(ISSUE_URL),
        targetRef: Option.some("i-1"),
        failureCategory: Option.none(),
      }),
    );
    expect(outcomes[1]?.outcome).toEqual(
      Option.some({
        status: "failed",
        targetUrl: Option.none(),
        targetRef: Option.none(),
        failureCategory: Option.some("no_permission"),
      }),
    );
    expect(outcomes[2]?.outcome).toEqual(Option.none());
  });

  it("fails every unanswered item when the whole call was refused", () => {
    const outcomes = multiExecuteOutcomes(
      { successful: false, error: 'auth must be "user" or "workspace"', data: null },
      items,
    );

    expect(outcomes.map(({ outcome }) => Option.map(outcome, ({ status }) => status))).toEqual([
      Option.some("failed"),
      Option.some("failed"),
      Option.some("failed"),
    ]);
    expect(
      outcomes[0]?.outcome.pipe(Option.flatMap(({ failureCategory }) => failureCategory)),
    ).toEqual(Option.some("rejected"));
  });

  it("leaves items unresolved when the result cannot be read", () => {
    expect(multiExecuteOutcomes("unexpected", items).map(({ outcome }) => outcome)).toEqual([
      Option.none(),
      Option.none(),
      Option.none(),
    ]);
  });
});

describe("memory outcomes", () => {
  it("records the memory id of a change", () => {
    expect(memoryResultOutcome({ remembered: true, memoryId: "memory-1" })).toEqual({
      status: "succeeded",
      targetUrl: Option.none(),
      targetRef: Option.some("memory-1"),
      failureCategory: Option.none(),
    });
    expect(memoryResultOutcome({ forgotten: true }).status).toBe("succeeded");
  });

  it("treats a result that changed nothing as rejected", () => {
    expect(memoryResultOutcome({ forgotten: false }).failureCategory).toEqual(
      Option.some("rejected"),
    );
    expect(memoryResultOutcome({ remembered: false }).status).toBe("failed");
  });

  it("separates tool refusals from internal failures", () => {
    const refusal = new Error(
      JSON.stringify({ error: { guidance: "Only circle facts can be written here." } }),
    );
    const internal = new Error(
      JSON.stringify({ error: { guidance: "This tool hit an internal Reintersect error." } }),
    );

    expect(memoryFailureCategory(refusal)).toBe("rejected");
    expect(memoryFailureCategory(internal)).toBe("unknown");
  });
});
