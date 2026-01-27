import { redirect, t } from "elysia";
import { createId } from "@paralleldrive/cuid2";
import { captureException } from "@sentry/bun";
import { sign } from "jsonwebtoken";
import { createElysia } from "./elysia";
import { db, redis } from "@/db";
import { auth } from "@/auth";
import { sendOrgInviteEmail } from "@/emails";
import { dev } from "@/dev";
import {
  appUrl,
  createFeaturebaseHash,
  createIntercomHash,
  getResourceValue,
  uploadUserImage,
  validatePaid,
} from "@/utils";
import { getFile } from "@/fs";
import { posthog } from "@/posthog";
import { Resource } from "sst";
import { log } from "@/log";
import { getMeiliIndex, meili } from "@/meilisearch";
import { generateTenantToken } from "meilisearch/token";
import { TokenSearchRules } from "meilisearch";
import assert from "assert";

export interface MemberInvite {
  memberId: string;
  role: "admin" | "member";
  inviterId: string;
}

const validateBetterAuthError = (error: unknown, code: string) =>
  error instanceof Error &&
  "body" in error &&
  typeof error.body === "object" &&
  error.body !== null &&
  "code" in error.body &&
  error.body?.code === code;

export const memberHandle = createElysia({
  guardUser: true,
  guardOrg: true,
  detail: { tags: ["Member"] },
})
  .get("/member/intercom", async ({ user }) => {
    const intercomJwt = {
      user_id: user.id,

      user_email: user.email,
    };

    const token = sign(
      intercomJwt,
      process.env.AVOID_SST_USE_INFISICAL
        ? process.env.INTERCOM_API_SECRET!
        : Resource.INTERCOM_API_SECRET.value,
      {
        expiresIn: "1h",
      }
    );

    return { token, hash: createIntercomHash(user.id) };
  })
  .get("/member/featurebase", async ({ user, request: { headers } }) => {
    const userData = {
      name: `${user.firstName} ${user.lastName}`,
      email: user.email,
      userId: user.id,

      profilePicture: user.image ? getFile({ key: user.image, cdn: "apollo" }) : undefined,

      companies: (await auth.api.listOrganizations({ headers })).map(({ id, name, createdAt }) => ({
        id,
        name,
        createdAt: createdAt.toISOString(),
      })),
    };

    const token = sign(
      userData,
      process.env.AVOID_SST_USE_INFISICAL
        ? process.env.FEATUREBASE_JWT_SECRET!
        : Resource.FEATUREBASE_JWT_SECRET.value,
      {
        algorithm: "HS256",
      }
    );

    const hash = createFeaturebaseHash(user.id);

    return { token, userHash: hash };
  })
  .get("/member/meilisearch", async ({ member, user, org }) => {
    const { result: circles } = await db.team.findMany({
      where: {
        orgId: org.id,
        teamMembers: {
          some: {
            memberId: member.id,
            disabled: false,
            member: {
              deactivated: false,
            },
          },
        },
      },
      select: { id: true },
    });

    const searchRules = {
      members: {
        filter: `orgId = "${org.id}"`,
      },
      circles: {
        filter: `orgId = "${org.id}" AND id IN [${circles.map(({ id }) => id).join(", ")}]`,
      },
      posts: {
        filter: `orgId = "${org.id}" AND teamId IN [${circles.map(({ id }) => id).join(", ")}]`,
      },
      comments: {
        filter: `orgId = "${org.id}" AND teamId IN [${circles.map(({ id }) => id).join(", ")}]`,
      },
    } satisfies TokenSearchRules;

    log.debug({ searchRules, member, user, org }, "Generated search rules for MeiliSearch");

    const { results: keys } = await meili.getKeys({
      limit: 20,
      offset: 0,
    });
    const searchKey = keys.find(
      ({ name, actions }) =>
        name === "Default Chat API Key" &&
        actions.length === 2 &&
        actions.some((action) => action === "search") &&
        actions.some((action) => action === "chatCompletions")
    );

    if (!searchKey) {
      log.error({ keys }, "Search key not found");
      throw new Error("Search key not found");
    }

    const token = await generateTenantToken({
      apiKey: searchKey.key,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
      apiKeyUid: searchKey.uid,
      searchRules,
    });

    return { token };
  })
  .get(
    "/member/featurebase/sso",

    async ({ query: { return_to, justReturnToken }, user, request: { headers } }) => {
      const userData = {
        name: `${user.firstName} ${user.lastName}`,
        email: user.email,
        userId: user.id,

        profilePicture: user.image ? getFile({ key: user.image, cdn: "apollo" }) : undefined,

        companies: (await auth.api.listOrganizations({ headers })).map(
          ({ id, name, createdAt }) => ({
            id,
            name,
            createdAt: createdAt.toISOString(),
          })
        ),
      };

      posthog.capture({
        distinctId: user.id,
        event: "featurebase_sso_login",
        properties: {
          $set_once: {
            featurebase_sso_login: true,
          },
        },
      });

      const token = sign(userData, getResourceValue("FEATUREBASE_JWT_SECRET"), {
        algorithm: "HS256",
      });

      if (justReturnToken) {
        return { token };
      }

      const redirectUrl = new URL("https://roadmap.reintersect.com/api/v1/auth/access/jwt");

      if (return_to) {
        redirectUrl.searchParams.set("return_to", return_to);
      }

      redirectUrl.searchParams.set("jwt", token);

      return redirect(redirectUrl.toString(), 307);
    },
    {
      query: t.Object({
        return_to: t.Optional(t.String()),
        justReturnToken: t.Optional(t.Boolean()),
      }),
    }
  )
  .post(
    "/member",
    async ({
      request: { headers },
      body: { email, role },
      org: { id: orgId, name: orgName },
      user: { id: userId, firstName: userFirstName },
      member: { id: memberId },
    }) => {
      const unpaid = await validatePaid(orgId);
      if (unpaid) return unpaid;

      const { success } = await auth.api.hasPermission({
        headers,
        body: { permission: { member: ["create"] } },
      });
      if (!success) {
        return new Response("Unauthorized", { status: 401 });
      }

      try {
        const invite = await auth.api.createInvitation({
          body: {
            email,
            role: [role],
            // firstName,
            organizationId: orgId,
          },
          headers,
        });

        posthog.capture({
          distinctId: userId,
          event: "member_invited",
          properties: {
            email,
            role,
            orgId,
            action: "initial_invite",
          },
          groups: {
            company: orgId,
          },
        });

        return invite;
      } catch (e) {
        if (validateBetterAuthError(e, "USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION")) {
          const invitations = await auth.api.listInvitations({
            headers,
          });
          const invitation = invitations.find(
            (invitation) => invitation.email === email && invitation.organizationId === orgId
          );
          if (!invitation) {
            return new Response("Invitation not found", { status: 404 });
          }
          await auth.api.cancelInvitation({
            body: {
              invitationId: invitation.id,
            },
            headers,
          });
          posthog.capture({
            distinctId: userId,
            event: "member_invited",
            properties: {
              email,
              role,
              orgId,
              action: "invite_recreated",
            },
            groups: {
              company: orgId,
            },
          });

          return auth.api.createInvitation({
            body: {
              email,
              role: [role],
              organizationId: orgId,
            },
            headers,
          });
        }

        if (validateBetterAuthError(e, "USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION")) {
          const { result: memberMaybe } = await db.member.findFirst({
            where: {
              user: { email },
              deactivated: true,
            },
          });

          if (!memberMaybe)
            return new Response("This is some giga weird shit, it shouldn't happen.", {
              status: 502,
            });

          const newInviteCode = `${await createId()}rein`;
          // 7 Days
          await redis.set(
            `reintersect::invite::${newInviteCode}`,
            JSON.stringify({
              memberId: memberMaybe.id,
              role,
              inviterId: memberId,
            } satisfies MemberInvite),
            "EX",
            7 * 24 * 60 * 60
          );
          const inviteLink = `${appUrl}/auth/accept-invite?id=${encodeURIComponent(newInviteCode)}`;
          if(dev) {
            log.debug({ email, inviteLink, userFirstName, orgName }, "Sending org invite email");
          }else {
            await sendOrgInviteEmail(email, inviteLink, userFirstName!, orgName);
          }

          posthog.capture({
            distinctId: userId,
            event: "member_invited",
            properties: {
              email,
              role,
              orgId,
              action: "deleted_member_reinvited",
            },
            groups: {
              company: orgId,
            },
          });

          return { SUCCESS: "OK", invitation: { organizationId: orgId } };
        }
        captureException(e);
        throw e;
      }
    },
    {
      body: t.Object({
        email: t.String(),
        role: t.Enum({
          admin: "admin",
          member: "member",
        }),
      }),
    }
  )
  .patch(
    "/member/me",
    async ({ body: { firstName, lastName, email, image, subtitle }, member, user, org }) => {
      const unpaid = await validatePaid(org.id);
      if (unpaid) return unpaid;

      if (image) {
        posthog.capture({
          distinctId: user.id,
          event: "member_image_updated",
          properties: {
            $set_once: {
              member_image_updated: true,
            },
          },
        });
      }
      const resolvedImage = image ? await uploadUserImage(image, user.id) : undefined;

      if (firstName || lastName || email || image) {
        const { result: userUpdated } = await db.user.update({
          where: {
            id: user.id,
          },
          data: {
            firstName,
            lastName,
            email,
            image: resolvedImage,
          },
          uncache: {
            uncacheKeys: [`reintersect::orgForUser::${org.id}::${user.id}`],
            hasPattern: false,
          },
          include: { members: true },
        });

        assert(userUpdated.firstName, "User first name is required");
        assert(userUpdated.lastName, "User last name is required");
        assert(userUpdated.email, "User email is required");

        const task = await getMeiliIndex("members").addDocuments(
          [
            {
              id: member.id,
              userId: userUpdated.id,
              firstName: userUpdated.firstName,
              lastName: userUpdated.lastName,
              subtitle: member.subtitle ?? undefined,
              avatar: getFile({ key: userUpdated.image }),
              email: userUpdated.email,
              orgId: org.id,
              createdAt: Math.floor(new Date(member.createdAt).getTime() / 1000),
              name: `${userUpdated.firstName} ${userUpdated.lastName}`,
            },
          ],
          {
            primaryKey: "id",
          }
        );

        log.debug(task, "Added member to MeiliSearch");
      }

      if (subtitle) {
        const { result: memberUpdated } = await db.member.update({
          where: {
            id: member.id,
          },
          data: {
            subtitle,
          },
          uncache: {
            uncacheKeys: [`reintersect::orgForUser::${org.id}::${user.id}`],
            hasPattern: false,
          },
          include: { user: true },
        });

        assert(memberUpdated.user.firstName, "User first name is required");
        assert(memberUpdated.user.lastName, "User last name is required");

        const task = await getMeiliIndex("members").addDocuments(
          [
            {
              id: memberUpdated.id,
              userId: memberUpdated.user.id,
              firstName: memberUpdated.user.firstName,
              lastName: memberUpdated.user.lastName,
              subtitle: memberUpdated.subtitle ?? undefined,
              avatar: getFile({ key: memberUpdated.user.image }),
              email: memberUpdated.user.email,
              orgId: org.id,
              createdAt: Math.floor(new Date(memberUpdated.createdAt).getTime() / 1000),
              name: `${memberUpdated.user.firstName} ${memberUpdated.user.lastName}`,
            },
          ],
          {
            primaryKey: "id",
          }
        );

        log.debug(task, "Added member to MeiliSearch");
      }
    },
    {
      body: t.Object({
        firstName: t.Optional(t.String()),
        lastName: t.Optional(t.String()),
        email: t.Optional(t.String()),
        image: t.Optional(t.File()),
        subtitle: t.Optional(t.String()),
      }),
    }
  )
  .patch(
    "/member/me/image",
    async ({ body: { image }, member }) => {
      const unpaid = await validatePaid(member.organizationId);
      if (unpaid) return unpaid;

      const resolvedImage = await uploadUserImage(image, member.userId);

      const { result: userUpdated } = await db.user.update({
        where: {
          id: member.userId,
        },
        data: {
          image: resolvedImage,
        },
      });

      posthog.capture({
        distinctId: member.userId,
        event: "member_image_updated",
        properties: {
          $set_once: { member_image_updated: true },
        },
      });

      const task = await getMeiliIndex("members").addDocuments(
        [
          {
            id: member.id,
            userId: userUpdated.id,
            firstName: userUpdated.firstName,
            lastName: userUpdated.lastName,
            subtitle: member.subtitle ?? undefined,
            avatar: getFile({ key: userUpdated.image }),
            orgId: member.organizationId,
            createdAt: Math.floor(new Date(member.createdAt).getTime() / 1000),
            name: `${userUpdated.firstName} ${userUpdated.lastName}`,
          },
        ],
        {
          primaryKey: "id",
        }
      );
      log.debug(task, "Added member to MeiliSearch");

      return { resolvedImage };
    },
    {
      body: t.Object({
        image: t.File(),
      }),
    }
  );
