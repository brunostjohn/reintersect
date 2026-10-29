import { describe, expect, it } from "vitest";
import {
  activeSessionMemberWhere,
  agentConversationAccessibleBy,
  agentConversationWritableBy,
  agentMemoryAccessibleBy,
  agentMemoryAccessibleInPairs,
  agentMemoryDeletableBy,
  circleAgentReaderCircleWhere,
  teamAccessibleBy,
} from "./accessPolicies.ts";
import { CIRCLE_AGENT_ACTOR_ID, circleAgentReader } from "./circleAgent.ts";

const HUMAN = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const HUMAN_MEMBER = {
  id: "member-1",
  organizationId: "org-1",
  userId: "user-1",
  deactivated: false,
};

const HUMAN_TEAM = {
  orgId: "org-1",
  teamMembers: { some: { memberId: "member-1", disabled: false, member: HUMAN_MEMBER } },
};

const HUMAN_WORKSPACE = { members: { some: HUMAN_MEMBER } };

const HUMAN_ADMIN_MEMBER = { ...HUMAN_MEMBER, role: { in: ["owner", "admin"] } };

const HUMAN_MEMORY = {
  organizationId: "org-1",
  OR: [
    { scopeKind: "member", memberId: "member-1", member: HUMAN_MEMBER },
    { scopeKind: "circle", team: HUMAN_TEAM },
    { scopeKind: "workspace", organization: HUMAN_WORKSPACE },
    { scopeKind: "repository", repositoryAvailable: true, organization: HUMAN_WORKSPACE },
  ],
};

const READER = circleAgentReader({ orgId: "org-1" });

const GRANTED_READER = circleAgentReader({ orgId: "org-1", grantCircleId: "circle-private" });

const READER_MEMBER = {
  id: CIRCLE_AGENT_ACTOR_ID,
  organizationId: "org-1",
  userId: CIRCLE_AGENT_ACTOR_ID,
  deactivated: false,
};

const READER_PUBLIC_CIRCLE = {
  visibility: "public",
  external: false,
  kind: "chat",
  OR: [
    { connectPeer: { is: null } },
    { connectPeer: { is: { status: { notIn: ["active", "paused"] } } } },
  ],
};

const READER_TEAM = { orgId: "org-1", OR: [READER_PUBLIC_CIRCLE] };

const READER_WORKSPACE = { id: "org-1" };

describe("human sessions", () => {
  it("keeps the member where", () => {
    expect(activeSessionMemberWhere(HUMAN)).toStrictEqual(HUMAN_MEMBER);
  });

  it("keeps circle access on active membership", () => {
    expect(teamAccessibleBy(HUMAN)).toStrictEqual(HUMAN_TEAM);
  });

  it("ignores a grant on a person's session", () => {
    expect(teamAccessibleBy({ ...HUMAN, grantCircleId: "circle-private" })).toStrictEqual(
      HUMAN_TEAM,
    );
  });

  it("keeps agent conversation access", () => {
    const grant = (permissions: ReadonlyArray<string>) => ({
      deletedAt: null,
      parentId: null,
      OR: [
        { memberId: "member-1" },
        {
          sharedWithMembers: {
            some: { memberId: "member-1", permission: { in: permissions } },
          },
        },
        { sharedWithCircles: { some: { permission: { in: permissions }, team: HUMAN_TEAM } } },
      ],
    });

    expect(agentConversationAccessibleBy(HUMAN)).toStrictEqual(grant(["read", "readWrite"]));
    expect(agentConversationWritableBy(HUMAN)).toStrictEqual(grant(["readWrite"]));
  });

  it("keeps memory access", () => {
    expect(agentMemoryAccessibleBy(HUMAN)).toStrictEqual(HUMAN_MEMORY);
  });

  it("keeps pair memory access", () => {
    expect(
      agentMemoryAccessibleInPairs(HUMAN, [
        { memberAId: "member-1", memberBId: "member-2" },
        { memberAId: "member-3", memberBId: "member-4" },
      ]),
    ).toStrictEqual({
      organizationId: "org-1",
      OR: [
        HUMAN_MEMORY,
        {
          scopeKind: "pair",
          pairMemberAId: "member-1",
          pairMemberBId: "member-2",
          organization: HUMAN_WORKSPACE,
        },
      ],
    });
  });

  it("keeps memory deletion", () => {
    expect(agentMemoryDeletableBy(HUMAN)).toStrictEqual({
      organizationId: "org-1",
      OR: [
        { scopeKind: "member", memberId: "member-1", member: HUMAN_MEMBER },
        {
          scopeKind: "circle",
          team: {
            orgId: "org-1",
            teamMembers: {
              some: {
                memberId: "member-1",
                disabled: false,
                member: HUMAN_MEMBER,
                role: { in: ["owner", "admin"] },
              },
            },
          },
        },
        { scopeKind: "workspace", organization: { members: { some: HUMAN_ADMIN_MEMBER } } },
        {
          scopeKind: "repository",
          repositoryAvailable: true,
          organization: { members: { some: HUMAN_ADMIN_MEMBER } },
        },
        {
          scopeKind: { in: ["circle", "workspace", "repository"] },
          OR: [
            { provenance: { some: { authorMemberId: "member-1" } } },
            { aboutMemberId: "member-1" },
          ],
          AND: [
            {
              OR: [
                { scopeKind: "circle", team: HUMAN_TEAM },
                { scopeKind: "workspace", organization: HUMAN_WORKSPACE },
                {
                  scopeKind: "repository",
                  repositoryAvailable: true,
                  organization: HUMAN_WORKSPACE,
                },
              ],
            },
          ],
        },
      ],
    });
  });
});

describe("agent reader", () => {
  it("reads public, internal, unconnected chat circles of its workspace", () => {
    expect(teamAccessibleBy(READER)).toStrictEqual(READER_TEAM);
  });

  it("treats a circle whose own peer isn't active or paused as unconnected", () => {
    const [publicCircles] = circleAgentReaderCircleWhere(READER).OR ?? [];

    expect(publicCircles?.OR).toStrictEqual([
      { connectPeer: { is: null } },
      { connectPeer: { is: { status: { notIn: ["active", "paused"] } } } },
    ]);
  });

  it("adds the granted circle", () => {
    expect(teamAccessibleBy(GRANTED_READER)).toStrictEqual({
      orgId: "org-1",
      OR: [READER_PUBLIC_CIRCLE, { id: "circle-private" }],
    });
  });

  it("adds a list of granted circles only when one is given", () => {
    expect(
      teamAccessibleBy(
        circleAgentReader({ orgId: "org-1", grantCircleIds: ["posts-1", "posts-2"] }),
      ),
    ).toStrictEqual({
      orgId: "org-1",
      OR: [READER_PUBLIC_CIRCLE, { id: { in: ["posts-1", "posts-2"] } }],
    });
    expect(
      teamAccessibleBy(circleAgentReader({ orgId: "org-1", grantCircleIds: [] })),
    ).toStrictEqual(READER_TEAM);
  });

  it("shares one circle where with the search access policy", () => {
    expect(circleAgentReaderCircleWhere(GRANTED_READER)).toStrictEqual(
      teamAccessibleBy(GRANTED_READER),
    );
  });

  it("matches no member", () => {
    expect(activeSessionMemberWhere(READER)).toStrictEqual(READER_MEMBER);
  });

  it("reads workspace memory but no personal memory", () => {
    expect(agentMemoryAccessibleBy(READER)).toStrictEqual({
      organizationId: "org-1",
      OR: [
        { scopeKind: "member", memberId: CIRCLE_AGENT_ACTOR_ID, member: READER_MEMBER },
        { scopeKind: "circle", team: READER_TEAM },
        { scopeKind: "workspace", organization: READER_WORKSPACE },
        { scopeKind: "repository", repositoryAvailable: true, organization: READER_WORKSPACE },
      ],
    });
  });

  it("reads no pair memory", () => {
    expect(
      agentMemoryAccessibleInPairs(READER, [{ memberAId: "member-1", memberBId: "member-2" }]),
    ).toStrictEqual(agentMemoryAccessibleBy(READER));
  });

  it("reads agent conversations only through circle shares", () => {
    expect(agentConversationAccessibleBy(READER)).toStrictEqual({
      deletedAt: null,
      parentId: null,
      OR: [
        { memberId: CIRCLE_AGENT_ACTOR_ID },
        {
          sharedWithMembers: {
            some: { memberId: CIRCLE_AGENT_ACTOR_ID, permission: { in: ["read", "readWrite"] } },
          },
        },
        {
          sharedWithCircles: {
            some: { permission: { in: ["read", "readWrite"] }, team: READER_TEAM },
          },
        },
      ],
    });
  });

  it("deletes workspace memory only through an admin membership it never has", () => {
    const deletable = agentMemoryDeletableBy(READER);
    const readerAdmin = {
      members: { some: { ...READER_MEMBER, role: { in: ["owner", "admin"] } } },
    };

    expect(deletable.OR).toContainEqual({ scopeKind: "workspace", organization: readerAdmin });
    expect(deletable.OR).toContainEqual({
      scopeKind: "repository",
      repositoryAvailable: true,
      organization: readerAdmin,
    });
  });
});
