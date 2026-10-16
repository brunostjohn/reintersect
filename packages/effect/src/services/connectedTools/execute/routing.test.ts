import type { ComposioConnections } from "#services/connectedTools/catalogTypes";
import type { ComposioToolRef } from "#services/connectedTools/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Either, Option } from "effect";
import { routeComposioItem } from "./routing";

const ACTOR = { memberId: "member-1", orgId: "org-1" };

const toolRef = (slug: string, toolkit: string): ComposioToolRef => ({
  source: "composio",
  slug,
  toolkit,
  version: "20261001_00",
  readOnly: true,
  destructive: false,
  noAuth: false,
  inputSchema: {},
});

const LINEAR = toolRef("LINEAR_LIST_ISSUES", "linear");

const GITHUB = toolRef("GITHUB_LIST_ISSUES", "github");

const NOTION = toolRef("NOTION_SEARCH", "notion");

const SLACK = toolRef("SLACK_SEND_MESSAGE", "slack");

const CONNECTIONS: ComposioConnections = new Map([
  [
    "linear",
    {
      toolkit: "linear",
      authType: "user",
      personalAccountId: Option.some("ca_linear_member"),
      workspaceAccountId: Option.none(),
    },
  ],
  [
    "github",
    {
      toolkit: "github",
      authType: "workspace",
      personalAccountId: Option.none(),
      workspaceAccountId: Option.some("ca_github_workspace"),
    },
  ],
  [
    "slack",
    {
      toolkit: "slack",
      authType: "both",
      personalAccountId: Option.some("ca_slack_member"),
      workspaceAccountId: Option.some("ca_slack_workspace"),
    },
  ],
] as const);

const route = (ref: ComposioToolRef, auth?: unknown) =>
  routeComposioItem({ ref, actor: ACTOR, auth, connections: CONNECTIONS });

describe("Composio item routing", () => {
  it("runs a personal-only toolkit as the member with the member's account", () => {
    expect(route(LINEAR)).toEqual(
      Either.right({
        scope: "personal",
        userId: "member-1",
        connectedAccountId: Option.some("ca_linear_member"),
      }),
    );
  });

  it("runs a workspace-only toolkit as the workspace with the workspace account", () => {
    expect(route(GITHUB)).toEqual(
      Either.right({
        scope: "workspace",
        userId: "workspace-org-1",
        connectedAccountId: Option.some("ca_github_workspace"),
      }),
    );
  });

  it("routes each item of a mixed batch on its own scope", () => {
    const routed = Array.map(
      [
        { ref: LINEAR, auth: undefined },
        { ref: GITHUB, auth: undefined },
        { ref: SLACK, auth: "workspace" },
      ],
      ({ ref, auth }) => Either.map(route(ref, auth), ({ scope }) => scope),
    );

    expect(routed).toEqual([
      Either.right("personal"),
      Either.right("workspace"),
      Either.right("workspace"),
    ]);
  });

  it("asks for auth when both scopes are connected and the item names neither", () => {
    expect(route(SLACK)).toEqual(
      Either.left(
        'Both a personal and a workspace connection exist for "slack". Re-issue this call with auth: "user" or auth: "workspace" on every tools[] item that uses "slack" tools.',
      ),
    );
    expect(
      Either.map(route(SLACK, "user"), ({ connectedAccountId }) => connectedAccountId),
    ).toEqual(Either.right(Option.some("ca_slack_member")));
  });

  it("refuses a scope the toolkit has no connection for", () => {
    expect(route(LINEAR, "workspace")).toEqual(
      Either.left(
        '"LINEAR_LIST_ISSUES" has no workspace-level connection, so auth: "workspace" cannot be used for it. Use auth: "user" or omit auth.',
      ),
    );
    expect(route(GITHUB, "user")).toEqual(
      Either.left(
        '"GITHUB_LIST_ISSUES" has no personal connection, so auth: "user" cannot be used for it. Use auth: "workspace" or omit auth.',
      ),
    );
  });

  it("rejects an auth value that is neither user nor workspace", () => {
    expect(route(LINEAR, "admin")).toEqual(
      Either.left('auth must be "user" or "workspace", but this call passed "admin".'),
    );
  });

  it("points the agent at createConnection for a toolkit with no connection", () => {
    expect(route(NOTION)).toEqual(
      Either.left(
        'The member has not connected "notion", so this tool did not run. Call createConnection with toolkitSlug "notion" and a purpose to ask them to connect it, then retry this tool once it reports connected.',
      ),
    );
  });
});
