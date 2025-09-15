import { redirect, t } from "elysia";
import { createId } from "@paralleldrive/cuid2";
import { captureException } from "@sentry/bun";
import jwt from "jsonwebtoken";
import { createElysia } from "./elysia";
import { db, redis } from "@/db";
import { auth } from "@/auth";
import { sendOrgInviteEmail } from "@/emails";
import {
  appUrl,
  createFeaturebaseHash,
  createIntercomHash,
  createNovuHash,
  uploadUserImage,
} from "@/utils";
import { getFile } from "@/fs";
import { posthog } from "@/posthog";
import { novu } from "@/novu";
import { Resource } from "sst";
import { error } from "console";

export interface MemberInvite {
  memberId: string;
  role: "admin" | "member";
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

    const token = jwt.sign(intercomJwt, Resource.INTERCOM_API_SECRET.value, {
      expiresIn: "1h",
    });

    return { token, hash: createIntercomHash(user.id) };
  })
  .get("/member/novu", async ({ member }) => ({ hash: createNovuHash(member.id) }))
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

    const token = jwt.sign(userData, Resource.FEATUREBASE_JWT_SECRET.value, {
      algorithm: "HS256",
    });

    const hash = createFeaturebaseHash(user.id);

    return { token, userHash: hash };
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

      const token = jwt.sign(userData, Resource.FEATUREBASE_JWT_SECRET.value, {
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
  .get(
    "/member/batch",
    async ({ query: { ids }, org }) => {
      if (!org) return new Response("Organization not found", { status: 404 });

      const { result: members } = await db.member.findMany({
        where: {
          id: { in: ids },
          organizationId: org.id,
          deactivated: false,
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              image: true,
            },
          },
        },
      });

      return members.map((member) => ({
        id: member.id,
        firstName: member.user.firstName || "",
        lastName: member.user.lastName || "",
        image: member.user.image ? getFile({ key: member.user.image, cdn: "apollo" }) : undefined,
      }));
    },
    {
      query: t.Object({
        ids: t.Array(t.String()),
      }),
    }
  )
  .patch(
    "/member/:id",
    async ({ body: { role }, params: { id }, org, request: { headers } }) => {
      const { success } = await auth.api.hasPermission({
        headers,
        body: { permission: { member: ["update"] } },
      });
      if (!success) {
        return new Response("Unauthorized", { status: 401 });
      }

      if (!org) return new Response("Organization not found", { status: 404 });

      const { result: member } = await db.member.findUnique({
        where: {
          id,
          organizationId: org.id,
        },
      });

      if (!member) return new Response("Member not found", { status: 404 });

      if (member.role.toLowerCase() === "owner") {
        return new Response("Cannot update owner role", { status: 400 });
      }

      const { result: updatedMember } = await db.member.update({
        where: {
          id,
          organizationId: org.id,
        },
        data: {
          role,
        },
        uncache: {
          uncacheKeys: [`reintersect::orgForUser::${org.id}::${member.userId}`],
          hasPattern: false,
        },
      });

      return updatedMember;
    },
    {
      body: t.Object({
        role: t.Enum({ admin: "admin", member: "member" }),
      }),
      params: t.Object({
        id: t.String(),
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
    }) => {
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

        if (validateBetterAuthError(error, "USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION")) {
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
            JSON.stringify({ memberId: memberMaybe.id, role } satisfies MemberInvite),
            "EX",
            7 * 24 * 60 * 60
          );
          const inviteLink = `${appUrl}/auth/acceptInvitation?id=${encodeURIComponent(newInviteCode)}`;
          await sendOrgInviteEmail(email, inviteLink, userFirstName!, orgName);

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
        }
        captureException(error);
        throw error;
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
  .delete(
    "/member/:id",
    async ({ params: { id }, org, request: { headers }, user }) => {
      const { success } = await auth.api.hasPermission({
        headers,
        body: { permission: { member: ["delete"] } },
      });
      if (!success) {
        return new Response("Unauthorized", { status: 401 });
      }

      const { result: member } = await db.member.update({
        where: {
          id,
          organizationId: org.id,
        },
        data: {
          deactivated: true,
        },
      });

      posthog.capture({
        distinctId: user.id,
        event: "member_deleted",
        properties: {
          deletedMemberId: id,
        },
        groups: {
          company: org.id,
        },
      });

      return member;
    },
    {
      params: t.Object({
        id: t.String(),
      }),
    }
  )
  .patch(
    "/member/me",
    async ({ body: { firstName, lastName, email, image, subtitle }, member, user, org }) => {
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
        const { result: updatedUser } = await db.user.update({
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

        for (const member of updatedUser.members) {
          await novu.subscribers.patch(
            {
              email: updatedUser.email,
              firstName: updatedUser.firstName,
              lastName: updatedUser.lastName,
              avatar: resolvedImage ? getFile({ key: resolvedImage }) : undefined,
              data: {
                userId: updatedUser.id,
                orgId: org.id,
              },
            },
            member.id
          );
        }
      }

      if (subtitle) {
        const { result: updatedMember } = await db.member.update({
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
        });
      }
    },
    {
      body: t.Object({
        firstName: t.Optional(t.String()),
        lastName: t.Optional(t.String()),
        email: t.Optional(t.String()),
        image: t.Optional(t.File({ type: "image/*" })),
        subtitle: t.Optional(t.String()),
      }),
    }
  )
  .patch(
    "/member/me/image",
    async ({ body: { image }, member }) => {
      const resolvedImage = await uploadUserImage(image, member.userId);

      await db.user.update({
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

      return { resolvedImage };
    },
    {
      body: t.Object({
        image: t.File(),
      }),
    }
  );
