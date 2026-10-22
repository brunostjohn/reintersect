import type { ExternalReferenceDetails, ExternalReferenceTarget } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { ExternalReferenceNotFound, snapshotOfReferenceDetails } from "@reintersect/effect/schema";
import { ConnectorResources } from "@reintersect/effect/services";
import { Cause, type Context, Effect, Exit, Layer, Option } from "effect";
import { resolvePublicLinkShare } from "./integrationsShareLinks";

const TOKEN = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const SESSION = { memberId: "member_1", orgId: "org_1", userId: "user_1" };

const CONVERSATION_PATH = "/circles/acme/conversation/post_1";

interface PublicLinkFixture {
  readonly kind: "post" | "decision" | "agentChat" | "chatMessage";
  readonly organizationId: string;
  readonly currentDecisionId: string | null;
  readonly decisionId?: string;
  readonly agentConversationId?: string;
}

interface PublicLinkLookup {
  readonly where: {
    readonly token: string;
    readonly kind: string;
    readonly organizationId: string;
  };
}

interface Recorded {
  readonly lookups: PublicLinkLookup[];
  readonly targets: ExternalReferenceTarget[];
}

interface WithLinkOptions {
  readonly link: PublicLinkFixture;
  readonly recorded: Recorded;
  readonly access?: "full" | "restricted";
}

const POST_LINK: PublicLinkFixture = {
  kind: "post",
  organizationId: "org_1",
  currentDecisionId: "decision_2",
};

const AGENT_CHAT_LINK: PublicLinkFixture = {
  kind: "agentChat",
  organizationId: "org_1",
  currentDecisionId: null,
  agentConversationId: "agent_1",
};

const detailsOf = (
  target: ExternalReferenceTarget,
  access: "full" | "restricted",
): ExternalReferenceDetails => {
  const base = {
    provider: "reintersect" as const,
    identifier: target.identifier,
    url: target.url ?? "",
    title: "Pricing with Northwind",
    description: null,
  };

  if (access === "restricted") return { ...base, kind: "post", access };
  if (target.provider === "reintersect" && target.kind === "agent") {
    return {
      ...base,
      kind: "agent",
      access,
      summary: null,
      lastActivityAt: null,
      ownerMemberId: "member_1",
      messageCount: 4,
    };
  }
  if (target.provider === "reintersect" && target.kind === "decision") {
    return {
      ...base,
      kind: "decision",
      access,
      postId: target.postId,
      circleId: "team_1",
      status: "current",
      outcome: null,
      ownerMemberIds: [],
      ownerNames: [],
      resolvedByName: null,
      decidedAt: "2026-10-01T00:00:00.000Z",
    };
  }

  return {
    ...base,
    kind: "post",
    access,
    circleId: "team_1",
    circleName: "Acme",
    circleSlug: "acme",
    circleEmoji: null,
    authorMemberId: null,
    authorName: null,
    replyCount: 0,
    createdAt: "2026-10-01T00:00:00.000Z",
    lastActivityAt: null,
    decision: null,
  };
};

const withLink = ({ link, recorded, access = "full" }: WithLinkOptions) =>
  Effect.provide(
    Layer.mergeAll(
      Layer.succeed(PrismaService, {
        publicLink: {
          findFirst: (lookup: PublicLinkLookup) => {
            recorded.lookups.push(lookup);

            const { where } = lookup;
            const matches =
              where.token === TOKEN &&
              where.kind === link.kind &&
              where.organizationId === link.organizationId;

            return Effect.succeed(
              matches
                ? {
                    decisionId: link.decisionId ?? null,
                    agentConversationId: link.agentConversationId ?? null,
                    post:
                      link.kind === "agentChat"
                        ? null
                        : {
                            id: "post_1",
                            currentDecisionId: link.currentDecisionId,
                            team: { slug: "acme" },
                          },
                  }
                : null,
            );
          },
        },
      } as never),
      Layer.succeed(
        ConnectorResources,
        ConnectorResources.make({
          resolveExternalReference: ({ target }) => {
            recorded.targets.push(target);

            return Effect.succeed({ details: detailsOf(target, access), target });
          },
          writeConnectorResourceSnapshot: ({ details, target }) =>
            Effect.succeed({
              externalRef: `reintersect:${target.identifier}`,
              next: { details: snapshotOfReferenceDetails(details).details, state: null },
              previous: null,
              revision: { previous: null, next: "revision_1" },
            }),
        }),
      ),
      Layer.succeed(BackgroundJobs, (() =>
        Effect.die("Unexpected job")) as unknown as Context.Tag.Service<typeof BackgroundJobs>),
    ),
  );

const recorder = (): Recorded => ({ lookups: [], targets: [] });

const failureOf = (url: string) =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(resolvePublicLinkShare({ session: SESSION, url }));

    return Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : exit;
  });

describe("integrations.resolvePublicLinkShare", () => {
  it.effect("answers the post a public link from the member's own workspace names", () => {
    const recorded = recorder();

    return Effect.gen(function* () {
      const details = yield* resolvePublicLinkShare({
        session: SESSION,
        url: `https://shared.reintersect.com/post/${TOKEN}`,
      });

      expect(details).toMatchObject({ kind: "post", access: "full", identifier: "post_1" });
      expect(recorded.lookups).toStrictEqual([
        {
          where: { token: TOKEN, kind: "post", organizationId: "org_1" },
          select: expect.anything(),
        },
      ]);
      expect(recorded.targets).toHaveLength(1);
      expect(recorded.targets[0]).toMatchObject({ provider: "reintersect", kind: "post" });
      expect(recorded.targets[0]?.url?.endsWith(CONVERSATION_PATH)).toBe(true);
      expect(JSON.stringify(details)).not.toContain(TOKEN);
    }).pipe(withLink({ link: POST_LINK, recorded }));
  });

  it.effect("answers the post's current decision for a decision link", () => {
    const recorded = recorder();

    return Effect.gen(function* () {
      const details = yield* resolvePublicLinkShare({
        session: SESSION,
        url: `https://shared.reintersect.com/decision/${TOKEN}`,
      });

      expect(details).toMatchObject({ kind: "decision", identifier: "decision_2" });
      expect(recorded.targets[0]).toMatchObject({
        kind: "decision",
        identifier: "decision_2",
        postId: "post_1",
      });
      expect(recorded.targets[0]?.url?.endsWith(`${CONVERSATION_PATH}#decision-decision_2`)).toBe(
        true,
      );
    }).pipe(withLink({ link: { ...POST_LINK, kind: "decision" }, recorded }));
  });

  it.effect("answers the decision that was shared even after the conversation moved on", () => {
    const recorded = recorder();

    return Effect.gen(function* () {
      const details = yield* resolvePublicLinkShare({
        session: SESSION,
        url: `https://shared.reintersect.com/decision/${TOKEN}`,
      });

      expect(details).toMatchObject({ kind: "decision", identifier: "decision_1" });
      expect(recorded.targets[0]?.url?.endsWith(`${CONVERSATION_PATH}#decision-decision_1`)).toBe(
        true,
      );
    }).pipe(
      withLink({ link: { ...POST_LINK, kind: "decision", decisionId: "decision_1" }, recorded }),
    );
  });

  it.effect("answers the agent chat a chat link shares", () => {
    const recorded = recorder();

    return Effect.gen(function* () {
      const details = yield* resolvePublicLinkShare({
        session: SESSION,
        url: `https://shared.reintersect.com/chat/${TOKEN}`,
      });

      expect(details).toMatchObject({ kind: "agent", access: "full", identifier: "agent_1" });
      expect(recorded.targets[0]).toMatchObject({ provider: "reintersect", kind: "agent" });
      expect(recorded.targets[0]?.url?.endsWith("/agents/agent_1")).toBe(true);
      expect(JSON.stringify(details)).not.toContain(TOKEN);
    }).pipe(withLink({ link: AGENT_CHAT_LINK, recorded }));
  });

  it.effect("refuses another workspace's link before reading any reference", () => {
    const recorded = recorder();

    return Effect.gen(function* () {
      expect(yield* failureOf(`https://shared.reintersect.com/post/${TOKEN}`)).toBeInstanceOf(
        ExternalReferenceNotFound,
      );
      expect(recorded.targets).toStrictEqual([]);
    }).pipe(withLink({ link: { ...POST_LINK, organizationId: "org_2" }, recorded }));
  });

  it.effect("leaves a chat message link plain without looking it up", () => {
    const recorded = recorder();

    return Effect.gen(function* () {
      expect(yield* failureOf(`https://shared.reintersect.com/message/${TOKEN}`)).toBeInstanceOf(
        ExternalReferenceNotFound,
      );
      expect(recorded.lookups).toStrictEqual([]);
      expect(recorded.targets).toStrictEqual([]);
    }).pipe(withLink({ link: { ...POST_LINK, kind: "chatMessage" }, recorded }));
  });

  it.effect("refuses a link whose segment does not match the stored kind", () => {
    const recorded = recorder();

    return Effect.gen(function* () {
      expect(yield* failureOf(`https://shared.reintersect.com/decision/${TOKEN}`)).toBeInstanceOf(
        ExternalReferenceNotFound,
      );
      expect(recorded.targets).toStrictEqual([]);
    }).pipe(withLink({ link: POST_LINK, recorded }));
  });

  it.effect("refuses a decision link once the conversation has no decision", () => {
    const recorded = recorder();

    return Effect.gen(function* () {
      expect(yield* failureOf(`https://shared.reintersect.com/decision/${TOKEN}`)).toBeInstanceOf(
        ExternalReferenceNotFound,
      );
      expect(recorded.targets).toStrictEqual([]);
    }).pipe(
      withLink({
        link: { ...POST_LINK, kind: "decision", currentDecisionId: null },
        recorded,
      }),
    );
  });

  it.effect("refuses a post whose circle the member cannot read", () =>
    Effect.gen(function* () {
      expect(yield* failureOf(`https://shared.reintersect.com/post/${TOKEN}`)).toBeInstanceOf(
        ExternalReferenceNotFound,
      );
    }).pipe(withLink({ link: POST_LINK, recorded: recorder(), access: "restricted" })),
  );

  it.effect("refuses embed, image and foreign-host links", () => {
    const recorded = recorder();

    return Effect.gen(function* () {
      const failures = yield* Effect.forEach(
        [
          `https://shared.reintersect.com/embed/post/${TOKEN}`,
          `https://shared.reintersect.com/post/${TOKEN}/og.png`,
          `https://example.com/post/${TOKEN}`,
        ],
        failureOf,
      );

      expect(failures.map((failure) => failure instanceof ExternalReferenceNotFound)).toStrictEqual(
        [true, true, true],
      );
      expect(recorded.lookups).toStrictEqual([]);
    }).pipe(withLink({ link: POST_LINK, recorded }));
  });
});
