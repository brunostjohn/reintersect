import type { Prisma } from "@reintersect/database";
import type { APIError, BetterAuthOptions } from "better-auth";
import type { Effect } from "effect";

export type ActiveApiKeyMember = Prisma.MemberGetPayload<{
  include: {
    organization: { include: { subscriptions: true } };
    user: true;
  };
}>;

export interface AuthRouteContext {
  readonly path?: string;
  readonly params?: { readonly id?: string };
}

export interface ApiKeySessionScope {
  readonly activeOrganizationId: string;
  readonly userId: string;
}

export interface SanitizeAuthBeforeOptions {
  readonly body: unknown;
  readonly loadSession: Effect.Effect<unknown, APIError>;
  readonly path: string;
}

interface CustomSessionPlugin {
  id: "custom-session";
  $Infer: {
    Session: {
      user: Record<string, unknown>;
    };
  };
}

export interface Auth {
  options: {
    plugins: [CustomSessionPlugin];
    user: {
      additionalFields: {
        firstName: {
          type: "string";
          required: false;
        };
        lastName: {
          type: "string";
          required: false;
        };
      };
    };
  } & BetterAuthOptions;
}
