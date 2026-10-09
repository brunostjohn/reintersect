import type { FlowWorld } from "./world.svelte";
import { AuthData, UserSchema } from "@reintersect/backend/client";
import { Effect, Schema } from "effect";
import { STORY_MEMBER_ID, STORY_ORG_ID } from "./slackRows";

export type HttpBase = "api" | "auth";

export interface HttpRoute {
  readonly base: HttpBase;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly handle: (request: Request) => Effect.Effect<Response>;
}

const CreatedWorkspace = Schema.Struct({ id: Schema.String, name: Schema.String });

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const encoded = <A, I>(schema: Schema.Schema<A, I>, value: A) =>
  Schema.encode(schema)(value).pipe(Effect.orDie, Effect.map(json));

const formText = (form: FormData, name: string) => {
  const value = form.get(name);

  return typeof value === "string" ? value.trim() : "";
};

const readForm = (request: Request) => Effect.promise(() => request.formData());

const STORY_TOKEN = { token: "storybook", hash: "storybook" };

const authData = (world: FlowWorld): typeof AuthData.Type => {
  const { user, org, offer } = world.onboarding;
  const session = { userId: user.id, activeOrganizationId: org?.id ?? null };
  const shared = {
    domainJoinOffer: offer,
    dismissedDomainJoinOffer: null,
    usesPublicEmailDomain: false,
    workspaceAccess: true,
    session,
    user: { ...user, image: null },
  };

  if (org === null) return { _tag: "Partial", hasOrganizations: false, ...shared };

  return {
    _tag: "Full",
    ...shared,
    org: { id: org.id, name: org.name },
    member: {
      id: STORY_MEMBER_ID,
      role: "owner",
      userId: user.id,
      organizationId: org.id,
      subtitle: null,
      createdAt: new Date(),
    },
    featurebase: STORY_TOKEN,
    intercom: STORY_TOKEN,
    meilisearch: { token: "storybook" },
    subscriptions: [],
  };
};

const organizationJson = (world: FlowWorld) =>
  world.onboarding.org === null
    ? []
    : [
        {
          id: world.onboarding.org.id,
          name: world.onboarding.org.name,
          slug: world.onboarding.org.slug,
          logo: null,
          createdAt: new Date().toISOString(),
          metadata: null,
        },
      ];

export const httpRoutes = (world: FlowWorld): ReadonlyArray<HttpRoute> => [
  {
    base: "api",
    method: "GET",
    path: "/user/auth-data",
    handle: () => Effect.suspend(() => encoded(AuthData, authData(world))),
  },
  {
    base: "api",
    method: "GET",
    path: "/passport/eligibility",
    handle: () => Effect.succeed(json({ eligible: false })),
  },
  {
    base: "api",
    method: "POST",
    path: "/onboarding/you",
    handle: (request) =>
      readForm(request).pipe(
        Effect.flatMap((form) => {
          world.onboarding.user = {
            ...world.onboarding.user,
            firstName: formText(form, "firstName"),
            lastName: formText(form, "lastName"),
          };

          return encoded(UserSchema, { ...world.onboarding.user, image: null });
        }),
      ),
  },
  {
    base: "api",
    method: "POST",
    path: "/workspace",
    handle: (request) =>
      readForm(request).pipe(
        Effect.flatMap((form) => {
          const name = formText(form, "name") || "Acme";
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

          world.onboarding.org = {
            id: STORY_ORG_ID,
            name,
            slug,
            emailDomain: null,
            letUsersJoinByDomain: false,
          };

          return encoded(CreatedWorkspace, { id: world.onboarding.org.id, name });
        }),
      ),
  },
  {
    base: "auth",
    method: "GET",
    path: "/organization/list",
    handle: () =>
      Effect.sync(() => {
        world.pace.after(400, () => world.onboarding.emit("profileSaved"));

        return json(organizationJson(world));
      }),
  },
  {
    base: "auth",
    method: "POST",
    path: "/organization/set-active",
    handle: () => Effect.sync(() => json(organizationJson(world)[0] ?? null)),
  },
];
