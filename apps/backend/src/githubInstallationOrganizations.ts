import { PrismaService } from "@reintersect/database";
import { Cache, Duration, Effect, Exit, Option } from "effect";

const INSTALLATION_ORGANIZATION_CACHE_CAPACITY = 1000;
const INSTALLED_ORGANIZATION_TTL = Duration.minutes(1);
const UNINSTALLED_ORGANIZATION_TTL = Duration.seconds(10);

export class GithubInstallationOrganizations extends Effect.Service<GithubInstallationOrganizations>()(
  "@reintersect/backend/GithubInstallationOrganizations",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;

      const organizations = yield* Cache.makeWith({
        capacity: INSTALLATION_ORGANIZATION_CACHE_CAPACITY,
        lookup: (installationId: string) =>
          db.workspaceIntegration
            .findFirst({
              where: {
                provider: "Github",
                status: "Active",
                githubProviderSpecifics: { installationId },
              },
              select: { organizationId: true },
            })
            .pipe(Effect.map(Option.fromNullable)),
        timeToLive: (exit) =>
          Exit.match(exit, {
            onFailure: () => Duration.zero,
            onSuccess: (organization) =>
              Option.match(organization, {
                onNone: () => UNINSTALLED_ORGANIZATION_TTL,
                onSome: () => INSTALLED_ORGANIZATION_TTL,
              }),
          }),
      });

      return { organizationOf: (installationId: string) => organizations.get(installationId) };
    }),
  },
) {}
