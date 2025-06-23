import { error, redirect, t } from "elysia";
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
import { env } from "@/env";
import { getFile } from "@/fs";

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
})
  .get("/member/intercom", async ({ user }) => {
    const intercomJwt = {
      user_id: user.id,

      user_email: user.email,
    };

    const token = jwt.sign(intercomJwt, env.INTERCOM_API_SECRET, {
      expiresIn: "1h",
    });

    return { token, hash: createIntercomHash(user.id) };
  })
  .get("/member/novu", async ({ user }) => ({ hash: createNovuHash(user.id) }))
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

    const token = jwt.sign(userData, env.FEATUREBASE_JWT_SECRET, {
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

      const token = jwt.sign(userData, env.FEATUREBASE_JWT_SECRET, {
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
  .patch(
    "/member/:id",
    async ({ body: { role }, params: { id }, org, request: { headers } }) => {
      const { success } = await auth.api.hasPermission({
        headers,
        body: { permission: { member: ["update"] } },
      });
      if (!success) {
        throw new Error("Unauthorized");
      }

      if (!org) return error(404, "Organization not found");

      const { result: member } = await db.member.findUnique({
        where: {
          id,
          organizationId: org.id,
        },
      });

      if (!member) throw new Error("Member not found");

      if (member.role.toLowerCase() === "owner") {
        throw new Error("Cannot update owner role");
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
      user: { firstName: userFirstName },
    }) => {
      const { success } = await auth.api.hasPermission({
        headers,
        body: { permission: { member: ["create"] } },
      });
      if (!success) {
        throw new Error("Unauthorized");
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

        return invite;
      } catch (error) {
        if (validateBetterAuthError(error, "USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION")) {
          const invitations = await auth.api.listInvitations({
            headers,
          });
          const invitation = invitations.find(
            (invitation) => invitation.email === email && invitation.organizationId === orgId
          );
          if (!invitation) {
            throw new Error("Invitation not found");
          }
          await auth.api.cancelInvitation({
            body: {
              invitationId: invitation.id,
            },
            headers,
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

          if (!memberMaybe) throw new Error("This is some giga weird shit, it shouldn't happen.");

          const newInviteCode = `${await createId()}rein`;
          // 10 min
          await redis.set(
            `reintersect::invite::${newInviteCode}`,
            JSON.stringify({ memberId: memberMaybe.id, role } satisfies MemberInvite),
            "EX",
            60 * 10
          );
          const inviteLink = `${appUrl}/auth/acceptInvitation?id=${encodeURIComponent(newInviteCode)}`;
          await sendOrgInviteEmail(email, inviteLink, userFirstName!, orgName);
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
    async ({ params: { id }, org, request: { headers } }) => {
      const { success } = await auth.api.hasPermission({
        headers,
        body: { permission: { member: ["delete"] } },
      });
      if (!success) {
        throw new Error("Unauthorized");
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
        });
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
  );
