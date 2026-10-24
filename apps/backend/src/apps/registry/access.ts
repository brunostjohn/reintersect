import { PrismaService } from "@reintersect/database";
import { isAdminRole } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { DbError, UnauthorizedError } from "#errors/index";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { APP_ROW_SELECT } from "./dto";
import { AppArchivedError, AppNotFoundError, AppsDisabledError } from "./errors";
import { integrationsEnabled } from "./flag";

interface LoadManagedAppOptions {
  readonly appId: string;
  readonly allowArchived?: boolean;
}

export const dbFailure = (message: string) => () => new DbError({ message });

export const isWorkspaceManager = (member: { readonly role: string }) => isAdminRole(member.role);

export const requireAppsAccess = Effect.gen(function* () {
  const current = yield* CurrentOrgAndMember;

  const enabled = yield* integrationsEnabled({ org: current.org, user: current.user });

  if (!enabled) return yield* new AppsDisabledError();

  return current;
});

export const loadManagedApp = Effect.fn("apps.loadManagedApp")(function* ({
  appId,
  allowArchived = false,
}: LoadManagedAppOptions) {
  const db = yield* PrismaService;

  const current = yield* requireAppsAccess;
  const app = yield* db.app
    .findFirst({
      where: { id: appId, organizationId: current.org.id, system: false },
      select: APP_ROW_SELECT,
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the app")),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(new AppNotFoundError({ appId }))),
    );

  if (app.ownerMemberId !== current.member.id && !isWorkspaceManager(current.member)) {
    return yield* new UnauthorizedError({
      message: "Only the app owner and workspace admins can manage this app",
    });
  }

  if (app.archivedAt !== null && !allowArchived) return yield* new AppArchivedError({ appId });

  return { current, app };
});
