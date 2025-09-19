import { t } from "elysia";
import { db } from "@/db";
import { createElysia } from "./elysia";
import { getFile } from "@/fs";

export const peopleHandle = createElysia({
  guardOrg: true,
  guardUser: true,
  detail: { tags: ["People"] },
})
  .get("/people", async ({ org: { id: organizationId }, member: { id: memberId } }) => {
    // THIS NEEDS TO BE MORE ROBUST AND WORK BETTER. MASSIVE MASSIVE MASSIVE ASS TODO HERE
    const { result: members } = await db.member.findMany({
      where: {
        organizationId,
        id: { not: memberId },
      },
      include: {
        user: true,
      },
    });

    return members.map((member) => ({
      ...member,
      user: {
        ...member.user,
        imageUrl: member.user.image ? getFile({ key: member.user.image }) : null,
      },
    }));
  })
  .get(
    "/people/:id",
    async ({ params: { id } }) => {
      const { result: person } = await db.member.findUnique({
        where: {
          id,
        },
        include: {
          user: true,
        },
      });

      if (!person) {
        return new Response("Person not found", { status: 404 });
      }

      return {
        ...person,
        user: {
          ...person.user,
          imageUrl: person.user.image ? getFile({ key: person.user.image }) : null,
        },
      };
    },
    {
      params: t.Object({
        id: t.String(),
      }),
    }
  );
