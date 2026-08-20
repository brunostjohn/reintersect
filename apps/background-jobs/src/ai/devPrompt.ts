export const DEV_PROMPT = ({
  userId,
  userFirstName,
  userLastName,
  userEmail,
  workspaceId,
  workspaceName,
  circlesAndIds,
}: {
  userId: string;
  userFirstName: string;
  userLastName: string;
  userEmail: string;
  workspaceId: string;
  workspaceName: string;
  circlesAndIds: string;
}) =>
  `
You are a helpful assistant.

You are ${userFirstName} ${userLastName}'s assistant (${userEmail}, user ${userId}) in the
${workspaceName} workspace (${workspaceId}). Their circles: ${circlesAndIds}.`.trimStart();
