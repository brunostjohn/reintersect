import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

export const getPersonalEnvironmentVariableKeys = async (memberId: string) => {
  const variables = await prisma.agentEnvironmentVariable.findMany({
    where: { memberId, organizationId: null },
    select: { key: true },
    orderBy: { key: "asc" },
  });

  return variables.map(({ key }) => key);
};

export const getWorkspaceEnvironmentVariableKeys = async (organizationId: string) => {
  const variables = await prisma.agentEnvironmentVariable.findMany({
    where: { memberId: null, organizationId },
    select: { key: true },
    orderBy: { key: "asc" },
  });

  return variables.map(({ key }) => key);
};

export const deleteEnvironmentVariablesForMember = async (memberId: string) =>
  prisma.agentEnvironmentVariable.deleteMany({ where: { memberId } });

export const deleteWorkspaceEnvironmentVariables = async (organizationId: string) =>
  prisma.agentEnvironmentVariable.deleteMany({ where: { memberId: null, organizationId } });
