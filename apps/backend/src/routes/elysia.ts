import { Elysia, ElysiaConfig, InferContext } from "elysia";
import { auth } from "@/auth";
import { guardOrg, guardUser } from "./guards";
import { db } from "@/db";
import { captureException, getActiveSpan, getRootSpan } from "@sentry/node";
import { log } from "@/log";

export interface CreateElysiaConfig<
  GuardOrg extends boolean | undefined,
  GuardUser extends boolean | undefined,
> {
  guardUser?: GuardUser;
  guardOrg?: GuardOrg;
}

// this is fine because we specifically mean an empty object type
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
type WithoutEmpty<T> = T extends T ? ({} extends T ? never : T) : never;

export const createElysia = <
  BasePath extends string = "",
  GuardOrg extends boolean | undefined = false,
  GuardUser extends boolean | undefined = false,
>(
  config: ElysiaConfig<BasePath> & CreateElysiaConfig<GuardOrg, GuardUser> = {
    guardOrg: false as GuardOrg,
    guardUser: false as GuardUser,
  }
) =>
  new Elysia(config)
    .derive(async function getUserAndOrg({ request: { headers } }) {
      const { session, user } = (await auth.api.getSession({ headers })) ?? {
        session: null,
        user: null,
      };

      const { result: org } = session?.activeOrganizationId
        ? await db.organization.findUnique({
            where: {
              id: session.activeOrganizationId,
            },
            include: {
              members: {
                where: {
                  userId: user?.id,
                },
              },
            },
            cache: {
              key: `reintersect::orgForUser::${session.activeOrganizationId}::${user?.id}`,
              ttl: 60 * 60 * 24,
            },
          })
        : { result: null };

      const member = org?.members[0];

      const activeSpan = getActiveSpan();
      if (activeSpan) {
        activeSpan.setAttribute("user.id", user?.id);
        activeSpan.setAttribute("user.email", user?.email);

        if (org) {
          activeSpan.setAttribute("org.id", org.id);
          activeSpan.setAttribute("org.name", org.name);
        }
        if (member) {
          activeSpan.setAttribute("member.id", member.id);
        }

        const rootSpan = getRootSpan(activeSpan);
        if (rootSpan) {
          rootSpan.setAttribute("user.id", user?.id);
          rootSpan.setAttribute("user.email", user?.email);
          if (org) {
            rootSpan.setAttribute("org.id", org.id);
            rootSpan.setAttribute("org.name", org.name);
          }
          if (member) {
            rootSpan.setAttribute("member.id", member.id);
          }
        }
      }

      // this assortment of magic type bullshit essentially ensures that when a guard is false, the value is null
      // and when a guard is true, the value is actually its correct type
      //
      // this is safe to do assuming the guards actually do their job
      return {
        session: session as NonNullable<(typeof config)["guardUser"]> extends true
          ? NonNullable<typeof session>
          : null,
        user: user as NonNullable<(typeof config)["guardUser"]> extends true
          ? NonNullable<typeof user>
          : null,
        org: org as NonNullable<(typeof config)["guardOrg"]> extends true
          ? NonNullable<typeof org>
          : null,
        member: member as NonNullable<(typeof config)["guardOrg"]> extends true
          ? NonNullable<typeof member>
          : null,
        stripeCustomerId: org?.stripeCustomerId as NonNullable<
          (typeof config)["guardOrg"]
        > extends true
          ? NonNullable<string>
          : null,
      };
    })
    .onBeforeHandle(async function guardUserAndOrg(context) {
      if (config?.guardUser && !(await guardUser(context)))
        return context.error(401, "Unauthorized");

      if (config?.guardOrg && !(await guardOrg(context))) return context.error(401, "Unauthorized");
    })
    .onError(({ error, code, headers, set, request, user, org }) => {
      log.error({ error, code, headers, set, request }, "Error");

      if (error instanceof Error) {
        captureException(error, {
          extra: {
            code,
            headers,
            set,
            request,
            org: org
              ? {
                  id: org.id,
                  name: org.name,
                }
              : undefined,
          },
          user: user
            ? {
                id: user.id,
                email: user.email,
                name: user.name,
              }
            : undefined,
        });

        return;
      }

      captureException(new Error("Unknown error", { cause: error }), {
        extra: {
          code,
          headers,
          set,
          request,
          org: org
            ? {
                id: org.id,
                name: org.name,
              }
            : undefined,
        },
        user: user
          ? {
              id: user.id,
              email: user.email,
              name: user.name,
            }
          : undefined,
      });
    });

export type Context<
  BasePath extends string = "",
  GuardOrg extends boolean | undefined = false,
  GuardUser extends boolean | undefined = false,
> = InferContext<ReturnType<typeof createElysia<BasePath, GuardOrg, GuardUser>>>;
