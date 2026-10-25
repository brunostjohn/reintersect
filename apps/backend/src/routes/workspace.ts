import type { RecordedApprovalVia, WorkspaceAccessReason } from "#workspaceAccess/index";
import { HttpApiBuilder, HttpServerRequest } from "@effect/platform";
import { invalidateWorkspacePublicPages } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Layer, Match, Option } from "effect";
import { Api } from "#api";
import { joinConvertedWorkspace } from "#connect/conversion";
import { connectHomeWorkspace } from "#connect/home";
import { DbError, WorkspaceAccessRequiredError } from "#errors/index";
import { previousOrganizationLogo, scheduleImageTransform } from "#imageTransforms";
import { scheduleUserMembersSync } from "#meilisearchSync";
import {
  AuthMiddlewareLive,
  CurrentPaid,
  CurrentSessionAndUser,
  OrgMiddlewareLive,
  PaidMiddlewareLive,
} from "#middleware/index";
import { consumePublicLinkClaim } from "#publicLinks/claim";
import { BetterAuth } from "#services/index";
import { genOrgSlug, uploadOrgImage } from "#utils";
import { seedWelcomePost } from "#workspace/seedWelcomePost";
import {
  markApproved,
  redeemInviteCode,
  scheduleWaitlistStreamEvent,
  workspaceAccess,
} from "#workspaceAccess/index";

const recordedApprovalVia = (accessVia: WorkspaceAccessReason | "invite_code" | "referral") =>
  Match.value(accessVia).pipe(
    Match.withReturnType<Option.Option<RecordedApprovalVia>>(),
    Match.when("connect", () => Option.some("connect" as const)),
    Match.when("public_link", () => Option.some("public_link" as const)),
    Match.when("approved_domain", () => Option.some("email_domain" as const)),
    Match.when("waitlist_disabled", () => Option.some("open_signup" as const)),
    Match.orElse(() => Option.none()),
  );

export const WorkspaceApiLive = HttpApiBuilder.group(Api, "Workspaces", (handlers) =>
  handlers
    .handle(
      "createWorkspace",
      Effect.fn("workspace.createWorkspace")(
        function* ({ payload: { name, logo, inviteCode } }) {
          const auth = yield* BetterAuth;
          const analytics = yield* AnalyticsService;
          const { user } = yield* CurrentSessionAndUser;
          const db = yield* PrismaService;
          const request = yield* HttpServerRequest.HttpServerRequest;

          const access = yield* workspaceAccess({
            userId: user.id,
            email: user.email,
            cookieHeader: request.headers.cookie,
          });
          const accessVia = yield* Option.match(access, {
            onSome: (reason) => Effect.succeed(reason),
            onNone: () =>
              inviteCode.pipe(
                Effect.mapError(() => new WorkspaceAccessRequiredError()),
                Effect.flatMap((rawCode) =>
                  redeemInviteCode({ userId: user.id, email: user.email, rawCode }),
                ),
                Effect.tapErrorTag("InviteCodeInvalidError", ({ reason }) =>
                  analytics.forSubject({ userId: user.id }).capture("invite_code_rejected", {
                    reason,
                  }),
                ),
                Effect.map(({ via }) => via),
              ),
          });

          const slug = yield* genOrgSlug(name).pipe(
            Effect.withSpan("utils.genOrgSlug"),
            Effect.mapError(
              () =>
                new DbError({
                  message: "Failed to generate organization slug",
                }),
            ),
          );

          const org = yield* auth.organisation.create({ name, slug });
          yield* scheduleUserMembersSync(user.id);
          yield* seedWelcomePost({
            organizationId: org.id,
            workspaceName: org.name,
            ownerUserId: user.id,
          });

          const session = analytics.forSubject({ userId: user.id, orgId: org.id });

          yield* session.capture("workspace_created", {
            target_workspace_id: org.id,
            workspace_slug: org.slug,
            access_via: accessVia,
            $set_once: { first_workspace_created_at: new Date() },
          });

          yield* session.groupIdentify("organization", org.id, {
            name: org.name,
            slug: org.slug,
          });

          yield* logo.pipe(
            Option.map(([uploadedLogo]) => uploadedLogo),
            Option.andThen((uploadedLogo) => uploadOrgImage(uploadedLogo, org.id)),
            Effect.flatten,
            Effect.tap((url) =>
              db.organization.update({
                where: { id: org.id },
                data: { logo: url, imageTransformedAt: null },
              }),
            ),
            Effect.tap((url) => scheduleImageTransform({ _tag: "org", id: org.id }, url)),
            Effect.catchTag("NoSuchElementException", () => Effect.succeed(undefined)),
            Effect.mapError(() => new DbError({ message: "Failed to update organization logo" })),
          );

          yield* joinConvertedWorkspace({
            cookieHeader: request.headers.cookie,
            workspace: { organizationId: org.id, userId: user.id },
          }).pipe(
            Effect.catchAllDefect((defect) =>
              Effect.logError("Failed to join the new workspace to its connect invite", {
                cause: defect,
              }),
            ),
          );

          yield* connectHomeWorkspace({ organizationId: org.id, ownerUserId: user.id }).pipe(
            logAndIgnoreFailure({
              label: "Failed to connect the new workspace to the home workspace",
              context: { organizationId: org.id },
            }),
          );

          yield* Effect.transposeMapOption(recordedApprovalVia(accessVia), (via) =>
            markApproved({ userId: user.id, email: user.email, via }),
          ).pipe(
            logAndIgnoreFailure({
              label: "Failed to record the workspace owner's approval",
              context: { organizationId: org.id },
            }),
          );

          yield* db.waitlist
            .findUnique({ where: { email: user.email.toLowerCase() }, select: { id: true } })
            .pipe(
              Effect.flatMap((waitlist) =>
                Effect.transposeMapOption(Option.fromNullable(waitlist), ({ id }) =>
                  scheduleWaitlistStreamEvent({
                    waitlistId: id,
                    event: { _tag: "workspace_created", organizationId: org.id },
                  }),
                ),
              ),
              logAndIgnoreFailure({
                label: "Failed to post the new workspace to the waitlist stream",
                context: { organizationId: org.id },
              }),
            );

          yield* consumePublicLinkClaim({
            cookieHeader: request.headers.cookie,
            workspaceId: org.id,
            userId: user.id,
          });

          return org;
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspace.createWorkspace", { cause: e }),
        ),
      ),
    )
    .handle(
      "updateWorkspace",
      Effect.fn("workspace.updateWorkspace")(
        function* ({
          payload: {
            logo: [logo],
          },
        }) {
          const auth = yield* BetterAuth;
          const { org, member } = yield* CurrentPaid;
          const analytics = yield* AnalyticsService;

          const session = analytics.forSubject({
            memberId: member.id,
            orgId: org.id,
            userId: member.userId,
          });
          const db = yield* PrismaService;

          yield* auth.hasPermission({
            permissions: {
              organization: ["update"],
            },
          });

          const previousLogo = yield* previousOrganizationLogo(org.id).pipe(
            Effect.mapError(() => new DbError({ message: "Failed to load organization logo" })),
          );
          const url = yield* uploadOrgImage(logo, org.id);

          yield* db.organization
            .update({
              where: { id: org.id },
              data: { logo: url, imageTransformedAt: null },
            })
            .pipe(
              Effect.mapError(
                () =>
                  new DbError({
                    message: "Failed to update organization logo",
                  }),
              ),
            );

          yield* scheduleImageTransform(
            { _tag: "org", id: org.id, previousImageKey: previousLogo },
            url,
          );
          yield* invalidateWorkspacePublicPages(org.id);

          yield* session.capture("workspace_image_updated", {
            $set_once: { first_workspace_image_updated_at: new Date() },
          });

          return { key: url };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspace.updateWorkspace", { cause: e }),
        ),
      ),
    )
    .handle(
      "updateWorkspaceImage",
      Effect.fn("workspace.updateWorkspaceImage")(
        function* ({
          payload: {
            image: [image],
          },
        }) {
          const auth = yield* BetterAuth;
          const { org, member } = yield* CurrentPaid;
          const db = yield* PrismaService;
          const analytics = yield* AnalyticsService;

          const session = analytics.forSubject({
            memberId: member.id,
            orgId: org.id,
            userId: member.userId,
          });

          yield* auth.hasPermission({
            permissions: {
              organization: ["update"],
            },
          });

          const previousLogo = yield* previousOrganizationLogo(org.id).pipe(
            Effect.mapError(() => new DbError({ message: "Failed to load organization logo" })),
          );
          const url = yield* uploadOrgImage(image, org.id);

          yield* db.organization
            .update({
              where: { id: org.id },
              data: { logo: url, imageTransformedAt: null },
            })
            .pipe(
              Effect.mapError(
                () =>
                  new DbError({
                    message: "Failed to update organization logo",
                  }),
              ),
            );

          yield* scheduleImageTransform(
            { _tag: "org", id: org.id, previousImageKey: previousLogo },
            url,
          );
          yield* invalidateWorkspacePublicPages(org.id);

          yield* session.capture("workspace_image_updated", {
            $set_once: { first_workspace_image_updated_at: new Date() },
          });

          return { key: url };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle workspace.updateWorkspaceImage", { cause: e }),
        ),
      ),
    ),
).pipe(Layer.provide(Layer.mergeAll(AuthMiddlewareLive, OrgMiddlewareLive, PaidMiddlewareLive)));
