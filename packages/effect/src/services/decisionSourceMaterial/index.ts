import type {
  ReadSourceMaterialOptions,
  ReadWebSourceMaterialOptions,
  SourceMaterial,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option } from "effect";
import { webRef } from "#schema/connectorEvents";
import { GithubReferences } from "#services/githubReferences/index";
import { GranolaReferences } from "#services/granolaReferences/index";
import { LinearIssues } from "#services/linearIssues/index";
import { SourceMaterialUnavailable, SourceMaterialUnsupported } from "./types";

export * from "./types";

const readWebMaterial = Effect.fn("DecisionSourceMaterial.readWeb")(function* ({
  orgId,
  target,
}: ReadWebSourceMaterialOptions) {
  const db = yield* PrismaService;

  const resource = yield* db.connectorResource
    .findUnique({
      where: {
        organizationId_externalRef: {
          organizationId: orgId,
          externalRef: webRef(target.identifier),
        },
        provider: "Web",
      },
      select: {
        goneAt: true,
        webPage: {
          select: {
            status: true,
            failure: true,
            author: true,
            publishedAt: true,
            content: { select: { text: true, version: true, truncated: true } },
          },
        },
      },
    })
    .pipe(
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new SourceMaterialUnavailable({ reason: "pending" })),
      ),
    );
  const page = resource.webPage;

  if (resource.goneAt !== null) {
    return yield* new SourceMaterialUnavailable({ reason: "gone" });
  }
  if (page === null || page.status === "Pending") {
    return yield* new SourceMaterialUnavailable({ reason: "pending" });
  }
  if (page.status === "Failed") {
    return yield* new SourceMaterialUnavailable({
      reason: page.failure === "not_found" ? "gone" : "provider_error",
    });
  }
  if (page.content === null || page.content.text.trim().length === 0) {
    return yield* new SourceMaterialUnavailable({ reason: "empty" });
  }

  return {
    parts: [
      {
        partId: `body:v${page.content.version}`,
        kind: "body",
        author: page.author,
        bot: false,
        url: target.url,
        text: page.content.text,
        truncated: page.content.truncated,
        createdAt: page.publishedAt?.toISOString() ?? null,
      },
    ],
    omittedKinds: [],
  } satisfies SourceMaterial;
});

export class DecisionSourceMaterial extends Effect.Service<DecisionSourceMaterial>()(
  "DecisionSourceMaterial",
  {
    effect: Effect.gen(function* () {
      const github = yield* GithubReferences;
      const granola = yield* GranolaReferences;
      const linear = yield* LinearIssues;

      return {
        read: Effect.fn("DecisionSourceMaterial.read")(
          ({ orgId, target }: ReadSourceMaterialOptions) =>
            Match.value(target).pipe(
              Match.discriminatorsExhaustive("provider")({
                web: (webTarget) => readWebMaterial({ orgId, target: webTarget }),
                reintersect: (reintersectTarget) =>
                  Effect.fail(
                    new SourceMaterialUnsupported({
                      provider: reintersectTarget.provider,
                      kind: reintersectTarget.kind,
                    }),
                  ),
                linear: (linearTarget) =>
                  linearTarget.kind === undefined || linearTarget.kind === "issue"
                    ? linear.readIssueMaterial({ orgId, identifier: linearTarget.identifier })
                    : Effect.fail(
                        new SourceMaterialUnsupported({
                          provider: "linear",
                          kind: linearTarget.kind,
                        }),
                      ),
                github: (githubTarget) => github.readMaterial({ orgId, target: githubTarget }),
                granola: (granolaTarget) =>
                  granola.readNoteMaterial({ orgId, target: granolaTarget }),
                integration: ({ kind, provider }) =>
                  Effect.fail(new SourceMaterialUnsupported({ provider, kind })),
              }),
            ),
        ),
      };
    }),
  },
) {}
