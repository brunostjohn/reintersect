import type { beforeHandleAwarenessPayload } from "@hocuspocus/server";
import type { CollabHostContext } from "#collab/host/hocuspocus";
import { describe, expect, it } from "@effect/vitest";
import { bindConnectionAwareness } from "./awarenessIdentity";

const CONTEXT: CollabHostContext = {
  actor: { memberId: "alice", organizationId: "org1", userId: "user-alice" },
  memberId: "alice",
  presence: { name: "Alice Doe", avatarUrl: "https://apollo.cdn.reintersect.com/avatars/alice" },
};

const CURSOR = { anchor: { type: 1 }, head: { type: 1 } };

interface AwarenessUpdateOptions {
  readonly states: Map<number, Record<string, unknown>>;
  readonly context?: CollabHostContext;
  readonly fromConnection?: boolean;
}

const awarenessUpdate = ({ states, context, fromConnection = true }: AwarenessUpdateOptions) =>
  ({
    states,
    context,
    connection: fromConnection ? {} : undefined,
  }) as unknown as beforeHandleAwarenessPayload<CollabHostContext>;

describe("bindConnectionAwareness", () => {
  it("replaces a client's claimed identity with the connection's member", () => {
    const states = new Map<number, Record<string, unknown>>([
      [
        11,
        {
          user: {
            kind: "member",
            memberId: "bob",
            name: "Bob the boss",
            avatarUrl: "https://evil.example/bob.png",
            color: "#AA00ff",
          },
          cursor: CURSOR,
        },
      ],
    ]);

    bindConnectionAwareness(awarenessUpdate({ states, context: CONTEXT }));

    expect(states.get(11)).toEqual({
      user: {
        kind: "member",
        memberId: "alice",
        name: "Alice Doe",
        avatarUrl: "https://apollo.cdn.reintersect.com/avatars/alice",
        color: "#AA00ff",
      },
      cursor: CURSOR,
    });
  });

  it("turns a claimed agent or mirrored caret into the sender's own and drops a bad colour", () => {
    const states = new Map<number, Record<string, unknown>>([
      [12, { user: { kind: "agent", writing: true, color: "red" }, cursor: CURSOR, mirror: true }],
    ]);

    bindConnectionAwareness(awarenessUpdate({ states, context: CONTEXT }));

    expect(states.get(12)).toEqual({
      user: {
        kind: "member",
        memberId: "alice",
        name: "Alice Doe",
        avatarUrl: "https://apollo.cdn.reintersect.com/avatars/alice",
      },
      cursor: CURSOR,
    });
  });

  it("drops every state from a connection that hasn't been authenticated", () => {
    const states = new Map<number, Record<string, unknown>>([[13, { user: { name: "Who" } }]]);

    bindConnectionAwareness(
      awarenessUpdate({
        states,
        context: { actor: CONTEXT.actor },
      }),
    );

    expect(states.size).toBe(0);
  });

  it("leaves states relayed from another replica as they arrived", () => {
    const relayed = { user: { kind: "member", memberId: "carol", name: "Carol" }, mirror: true };
    const states = new Map<number, Record<string, unknown>>([[14, relayed]]);

    bindConnectionAwareness(awarenessUpdate({ states, fromConnection: false }));

    expect(states.get(14)).toBe(relayed);
  });
});
