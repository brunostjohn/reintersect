import { db } from "./db";
import "./init";

export async function main() {
  const bruno = await db.user.create({
    data: {
      name: "Bruno St John",
      email: "brunost.john@icloud.com",
      emailVerified: true,
      firstName: "Bruno",
      lastName: "St John",
    },
  });

  const fabia = await db.user.create({
    data: {
      name: "Fabia Becaus",
      email: "fabia@reintersect.com",
      emailVerified: true,
      firstName: "Fabia",
      lastName: "Becaus",
    },
  });

  const brunoRe = await db.user.create({
    data: {
      name: "Bruno St John",
      email: "bruno@reintersect.com",
      emailVerified: true,
      firstName: "Bruno",
      lastName: "St John",
    },
  });

  const reintersect = await db.organization.create({
    data: {
      name: "Reintersect",
      slug: "reintersect",
    },
  });

  await db.member.create({
    data: {
      organizationId: reintersect.id,
      userId: brunoRe.id,
      role: "admin",
    },
  });

  await db.member.create({
    data: {
      organizationId: reintersect.id,
      userId: fabia.id,
      role: "admin",
    },
  });

  await db.member.create({
    data: {
      organizationId: reintersect.id,
      userId: bruno.id,
      role: "admin",
    },
  });
}
