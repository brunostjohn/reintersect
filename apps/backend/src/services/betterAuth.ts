import type { Subscription } from "@better-auth/stripe";
import type { Headers as EffectHeaders } from "@effect/platform";
import { Effect } from "effect";
import { auth } from "#auth/index";
import {
  BetterAuthError,
  UnauthorizedError,
  UserAlreadyInvitedToThisOrganisationError,
  UserIsAlreadyAMemberOfThisOrganisationError,
} from "#errors/index";
import { extractHeaders as extractHeadersUtils } from "#utils";

const extractHeaders = (headersMaybe?: EffectHeaders.Headers) =>
  extractHeadersUtils(headersMaybe).pipe(
    Effect.mapError(
      (error) =>
        new BetterAuthError({ message: "Failed to extract headers", originalError: error }),
    ),
  );

const validateBetterAuthError = (error: unknown, code: string) =>
  error instanceof Error &&
  "body" in error &&
  typeof error.body === "object" &&
  error.body !== null &&
  "code" in error.body &&
  error.body?.code === code;

type OrganizationRole = "admin" | "member" | "owner";

interface Invitation {
  id: string;
  email: string;
  role: OrganizationRole;
  organizationId: string;
}

interface AcceptedInvitation {
  member: {
    id: string;
  };
}

interface Organization {
  id: string;
  name: string;
  createdAt: Date;
}

export class BetterAuth extends Effect.Service<BetterAuth>()(
  "@reintersect/backend/services/betterAuth/BetterAuth",
  {
    effect: Effect.gen(function* () {
      yield* Effect.logDebug("Initializing BetterAuth");

      return {
        mcp: {
          getSession: Effect.fn("betterAuth.mcp.getSession")(function* (
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const session = yield* Effect.tryPromise({
              try: async () => await auth.api.getMcpSession({ headers }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to get mcp session", originalError: error }),
            });

            return session;
          }),
        },
        apiKey: {
          create: Effect.fn("betterAuth.apiKey.create")(function* (
            opts: NonNullable<Parameters<typeof auth.api.createApiKey>[0]>["body"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const apiKey = yield* Effect.tryPromise({
              try: async () => await auth.api.createApiKey({ headers, body: opts }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to create api key", originalError: error }),
            });

            return apiKey;
          }),
          verify: Effect.fn("betterAuth.apiKey.verify")(function* (
            opts: NonNullable<Parameters<typeof auth.api.verifyApiKey>[0]>["body"],
          ) {
            const apiKey = yield* Effect.tryPromise({
              try: async () => await auth.api.verifyApiKey({ body: opts }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to verify api key", originalError: error }),
            });

            return apiKey;
          }),
          get: Effect.fn("betterAuth.apiKey.get")(function* (
            opts: NonNullable<Parameters<typeof auth.api.getApiKey>[0]>["query"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const apiKey = yield* Effect.tryPromise({
              try: async () => await auth.api.getApiKey({ headers, query: opts }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to get api key", originalError: error }),
            });

            return apiKey;
          }),
          update: Effect.fn("betterAuth.apiKey.update")(function* (
            opts: NonNullable<Parameters<typeof auth.api.updateApiKey>[0]>["body"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const apiKey = yield* Effect.tryPromise({
              try: async () => await auth.api.updateApiKey({ headers, body: opts }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to update api key", originalError: error }),
            });

            return apiKey;
          }),
          delete: Effect.fn("betterAuth.apiKey.delete")(function* (
            opts: NonNullable<Parameters<typeof auth.api.deleteApiKey>[0]>["body"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const apiKey = yield* Effect.tryPromise({
              try: async () => await auth.api.deleteApiKey({ headers, body: opts }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to delete api key", originalError: error }),
            });

            return apiKey;
          }),
        },
        subscription: {
          list: Effect.fn("betterAuth.subscription.list")(function* (
            opts: NonNullable<Parameters<typeof auth.api.listActiveSubscriptions>[0]>["query"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const subscriptions = yield* Effect.tryPromise({
              try: async () => await auth.api.listActiveSubscriptions({ headers, query: opts }),
              catch: (error) =>
                new BetterAuthError({
                  message: "Failed to list subscriptions",
                  originalError: error,
                }),
            });

            return subscriptions as Subscription[];
          }),
        },
        user: {
          update: Effect.fn("betterAuth.user.update")(function* (
            body: NonNullable<Parameters<typeof auth.api.updateUser>[0]>["body"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            return yield* Effect.tryPromise({
              try: async () => await auth.api.updateUser({ headers, body, asResponse: true }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to update user", originalError: error }),
            });
          }),
        },
        session: {
          get: Effect.fn("betterAuth.session.get")(function* (
            headersMaybe?: EffectHeaders.Headers,
            disableCookieCache = false,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const { session, user } = yield* Effect.tryPromise({
              try: async () =>
                await auth.api.getSession({ headers, query: { disableCookieCache } }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to get session", originalError: error }),
            }).pipe(Effect.map((res) => res ?? { session: null, user: null }));

            const firstName =
              user && "firstName" in user && typeof user.firstName === "string"
                ? user.firstName
                : null;
            const lastName =
              user && "lastName" in user && typeof user.lastName === "string"
                ? user.lastName
                : null;

            return {
              session,
              user: user ? { ...user, firstName, lastName } : null,
            };
          }),
          getForCookie: Effect.fn("betterAuth.session.getForCookie")(function* (
            sessionCookie: string,
          ) {
            const result = yield* Effect.tryPromise({
              try: async () =>
                await auth.api.getSession({
                  headers: new Headers({ cookie: sessionCookie }),
                  query: { disableCookieCache: true },
                }),
              catch: (error) =>
                new BetterAuthError({
                  message: "Failed to verify integration session",
                  originalError: error,
                }),
            });

            return result ?? { session: null, user: null };
          }),
          getAsResponse: Effect.fn("betterAuth.session.getAsResponse")(function* (
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const session = yield* Effect.tryPromise({
              try: async () => await auth.api.getSession({ headers, asResponse: true }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to get session", originalError: error }),
            });

            return session;
          }),
        },
        hasPermission: Effect.fn("betterAuth.hasPermission")(function* (
          body: NonNullable<Parameters<typeof auth.api.hasPermission>[0]>["body"],
          headersMaybe?: EffectHeaders.Headers,
        ) {
          const headers = yield* extractHeaders(headersMaybe);

          const { success } = yield* Effect.tryPromise({
            try: async () => await auth.api.hasPermission({ body, headers }),
            catch: (error) =>
              new BetterAuthError({
                message: "Failed to check permission",
                originalError: error,
              }),
          });

          if (!success) {
            return yield* new UnauthorizedError({
              message: "You are not authorized to perform this action",
            });
          }

          return true;
        }),
        invitation: {
          accept: Effect.fn("betterAuth.invitation.accept")(function* (
            opts: NonNullable<Parameters<typeof auth.api.acceptInvitation>[0]>["body"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const invitation = yield* Effect.tryPromise({
              try: async () => await auth.api.acceptInvitation({ headers, body: opts }),
              catch: (error) =>
                new BetterAuthError({
                  message: "Failed to accept invitation",
                  originalError: error,
                }),
            });

            return invitation as AcceptedInvitation;
          }),
          get: Effect.fn("betterAuth.invitation.get")(function* (
            opts: NonNullable<Parameters<typeof auth.api.getInvitation>[0]>["query"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const invitation = yield* Effect.tryPromise({
              try: async () => await auth.api.getInvitation({ headers, query: opts }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to get invitation", originalError: error }),
            });

            return invitation as Invitation;
          }),
          list: Effect.fn("betterAuth.invitation.list")(function* (
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const invitations = yield* Effect.tryPromise({
              try: async () => await auth.api.listInvitations({ headers }),
              catch: (error) =>
                new BetterAuthError({
                  message: "Failed to list invitations",
                  originalError: error,
                }),
            });

            return invitations as Invitation[];
          }),
          cancel: Effect.fn("betterAuth.invitation.cancel")(function* (
            opts: NonNullable<Parameters<typeof auth.api.cancelInvitation>[0]>["body"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const invitation = yield* Effect.tryPromise({
              try: async () => await auth.api.cancelInvitation({ headers, body: opts }),
              catch: (error) =>
                new BetterAuthError({
                  message: "Failed to cancel invitation",
                  originalError: error,
                }),
            });

            return invitation as Invitation;
          }),
          create: Effect.fn("betterAuth.invitation.create")(function* (
            opts: NonNullable<Parameters<typeof auth.api.createInvitation>[0]>["body"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const invitation = yield* Effect.tryPromise({
              try: async () => await auth.api.createInvitation({ headers, body: opts }),
              catch: (error) => {
                if (
                  validateBetterAuthError(error, "USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION")
                ) {
                  return new UserAlreadyInvitedToThisOrganisationError({
                    message: "User already invited to this organization",
                  });
                }
                if (
                  validateBetterAuthError(error, "USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION")
                ) {
                  return new UserIsAlreadyAMemberOfThisOrganisationError({
                    message: "User is already a member of this organization",
                  });
                }
                return new BetterAuthError({
                  message: "Failed to create invitation",
                  originalError: error,
                });
              },
            });

            return invitation as Invitation;
          }),
        },
        organisation: {
          list: Effect.fn("betterAuth.organisation.list")(function* (
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const orgs = yield* Effect.tryPromise({
              try: async () => await auth.api.listOrganizations({ headers }),
              catch: (error) =>
                new BetterAuthError({
                  message: "Failed to list organizations",
                  originalError: error,
                }),
            });

            return orgs as Organization[];
          }),
          create: Effect.fn("betterAuth.organisation.create")(function* (
            opts: NonNullable<Parameters<typeof auth.api.createOrganization>[0]>["body"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const org = yield* Effect.tryPromise({
              try: async () => await auth.api.createOrganization({ headers, body: opts }),
              catch: (error) =>
                new BetterAuthError({
                  message: "Failed to create organization",
                  originalError: error,
                }),
            });

            if (!org) {
              return yield* new BetterAuthError({
                message: "Failed to create organization",
              });
            }

            return org;
          }),
          addMember: Effect.fn("betterAuth.organisation.addMember")(function* (opts: {
            readonly userId: string;
            readonly organizationId: string;
            readonly role: "member" | "admin" | "owner";
          }) {
            const member = yield* Effect.tryPromise({
              try: async () =>
                await auth.api.addMember({
                  body: {
                    userId: opts.userId,
                    organizationId: opts.organizationId,
                    role: opts.role,
                  },
                }),
              catch: (error) =>
                new BetterAuthError({ message: "Failed to add member", originalError: error }),
            });

            if (!member) {
              return yield* new BetterAuthError({
                message: "Failed to add member",
              });
            }

            return member;
          }),
          setActive: Effect.fn("betterAuth.organisation.setActive")(function* (
            opts: NonNullable<Parameters<typeof auth.api.setActiveOrganization>[0]>["body"],
            headersMaybe?: EffectHeaders.Headers,
          ) {
            const headers = yield* extractHeaders(headersMaybe);

            const organization = yield* Effect.tryPromise({
              try: async () => await auth.api.setActiveOrganization({ headers, body: opts }),
              catch: (error) =>
                new BetterAuthError({
                  message: "Failed to set active organization",
                  originalError: error,
                }),
            });

            return organization;
          }),
        },
      };
    }),
  },
) {}
