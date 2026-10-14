import type { APIRequest, APIRequestContext } from "@playwright/test";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { createTestUser, createTestWorkspace, type WorkspaceCircleChat } from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";

type StorageState = Awaited<ReturnType<APIRequestContext["storageState"]>>;

export interface WorkspaceActor {
  email: string;
  expectEmail: string;
  expectName: string;
  firstName: string;
  lastName: string;
  memberId: string;
  name: string;
  organizationId: string;
  searchTerm: string;
  subtitle: string;
  userId: string;
}

export interface WorkspaceActors {
  admin: WorkspaceActor;
  adminStorageState: StorageState;
  user: WorkspaceActor;
  userStorageState: StorageState;
  workspace: {
    id: string;
    name: string;
    slug: string;
  };
}

interface CreateWorkspaceActorsOptions {
  apiRequest: APIRequest;
  circleChat?: WorkspaceCircleChat;
  workerIndex: number;
}

export const createWorkspaceActors = async ({
  apiRequest,
  circleChat,
  workerIndex,
}: CreateWorkspaceActorsOptions) => {
  const runId = `${workerIndex}-${shortId()}`;
  const workspace = await createTestWorkspace({
    circleChat,
    name: `E2E Worker ${runId}`,
    slug: `e2e-worker-${runId}`,
  });

  if (!workspace.slug) {
    await workspace.deleteWorkspace();
    throw new Error("E2E workspace was created without a slug");
  }

  const [adminUser, memberUser] = await Promise.all([
    createTestUser({
      email: `e2e-bruno-${runId}@reintersect.com`,
      firstName: "Bruno",
      lastName: "St John",
      organizationId: workspace.id,
      role: "owner",
    }),
    createTestUser({
      email: `e2e-fabia-${runId}@reintersect.com`,
      firstName: "Fabia",
      lastName: "Becaus",
      organizationId: workspace.id,
      subtitle: "CEO / Co-founder",
    }),
  ]);
  const [adminSession, userSession] = await Promise.all([
    createAuthenticatedSession({
      apiRequest,
      email: adminUser.email,
      expectedOrganizationId: workspace.id,
    }),
    createAuthenticatedSession({
      apiRequest,
      email: memberUser.email,
      expectedOrganizationId: workspace.id,
    }),
  ]);

  const admin = {
    email: adminUser.email,
    expectEmail: adminUser.email,
    expectName: `${adminUser.firstName} ${adminUser.lastName}`,
    firstName: adminUser.firstName,
    lastName: adminUser.lastName,
    memberId: adminUser.memberId,
    name: `${adminUser.firstName} ${adminUser.lastName}`,
    organizationId: workspace.id,
    searchTerm: adminUser.email,
    subtitle: "CTO / Co-founder",
    userId: adminUser.userId,
  };
  const user = {
    email: memberUser.email,
    expectEmail: memberUser.email,
    expectName: `${memberUser.firstName} ${memberUser.lastName}`,
    firstName: memberUser.firstName,
    lastName: memberUser.lastName,
    memberId: memberUser.memberId,
    name: `${memberUser.firstName} ${memberUser.lastName}`,
    organizationId: workspace.id,
    searchTerm: memberUser.email,
    subtitle: "CEO / Co-founder",
    userId: memberUser.userId,
  };

  return {
    actors: {
      admin,
      adminStorageState: adminSession.storageState,
      user,
      userStorageState: userSession.storageState,
      workspace: { id: workspace.id, name: workspace.name, slug: workspace.slug },
    },
    cleanup: async () => {
      await Promise.all([
        signOutAuthenticatedSession(adminSession.requestContext),
        signOutAuthenticatedSession(userSession.requestContext),
      ]);
      await memberUser.deleteUser();
      await adminUser.deleteUser();
      await workspace.deleteWorkspace();
    },
  };
};
