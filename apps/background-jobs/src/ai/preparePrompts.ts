import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { GenericError } from "@reintersect/effect/errors";
import { PosthogService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { DEV_PROMPT } from "./devPrompt";
import { AGENT_MARKDOWN_CATALOG_PROMPT } from "./markdown";

export interface PreparePromptsOptions {
  memberId: string;
}

export const preparePromptsAndUserData = Effect.fn("ai.preparePromptsAndUserData")(function* ({
  memberId,
}: PreparePromptsOptions) {
  const db = yield* PrismaService;
  const posthog = yield* PosthogService;

  const { user, organization, teamMember } = yield* db.member
    .findUnique({
      where: {
        id: memberId,
        deactivated: false,
      },
      select: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        organization: {
          select: { id: true, name: true },
        },
        teamMember: {
          where: { disabled: false },
          select: {
            team: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    })
    .pipe(Effect.andThen(Option.fromNullable));

  if (!(user && organization && teamMember && user.id && organization.id)) {
    return yield* new GenericError({ message: "User, organization, or team member not found" });
  }

  const compiledPrompt = yield* Effect.if(dev, {
    onTrue: () =>
      Effect.succeed(
        DEV_PROMPT({
          userId: user.id,
          userFirstName: user.firstName ?? "",
          userLastName: user.lastName ?? "",
          userEmail: user.email,
          workspaceId: organization.id,
          workspaceName: organization.name,
          circlesAndIds: teamMember.map(({ team }) => `${team.name} (ID: ${team.id})`).join(", "),
        }),
      ),
    onFalse: () =>
      posthog.prompts
        .get("reintersect-agent", {
          userId: user.id,
          userFirstName: user.firstName ?? "",
          userLastName: user.lastName ?? "",
          userEmail: user.email,
          workspaceId: organization.id,
          workspaceName: organization.name,
          circlesAndIds: teamMember.map(({ team }) => `${team.name} (ID: ${team.id})`).join(", "),
        })
        .pipe(Effect.map(({ compiledPrompt }) => compiledPrompt)),
  });

  return {
    compiledPrompt: `${compiledPrompt}\n\n${AGENT_MARKDOWN_CATALOG_PROMPT}`,
    userData: {
      memberId,
      orgId: organization?.id ?? "",
      userId: user?.id ?? "",
      userFirstName: user?.firstName ?? "",
      userLastName: user?.lastName ?? "",
      userEmail: user?.email ?? "",
      workspaceId: organization?.id ?? "",
      workspaceName: organization?.name ?? "",
      circlesAndIds:
        teamMember?.map(({ team }) => `${team.name} (ID: ${team.id})`).join(", ") ?? "",
      organizationId: organization?.id ?? "",
    },
  };
});
