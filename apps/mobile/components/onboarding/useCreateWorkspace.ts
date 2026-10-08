import type { InviteCodeInvalidError } from "@reintersect/backend/client";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Effect, Either } from "effect";
import { useState } from "react";
import { markOnboardingSetupPending } from "@/components/onboarding/setupLaunch";
import { auth } from "@/lib/auth";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { haptics } from "@/lib/haptics";
import { clearPendingInviteCode, readPendingInviteCode } from "@/lib/pendingInvite";
import { workspaceAccessQueryOptions } from "@/lib/workspaceAccess";

type InviteCodeProblem = InviteCodeInvalidError["reason"] | "required";

const INVITE_CODE_PROBLEM_COPY: Record<InviteCodeProblem, () => string> = {
  not_found: m.onboarding_workspace_invite_code_not_found,
  used_up: m.onboarding_workspace_invite_code_used_up,
  expired: m.onboarding_workspace_invite_code_expired,
  own_workspace: m.onboarding_workspace_invite_code_own_workspace,
  required: m.onboarding_workspace_invite_code_required,
};

interface WorkspaceDraft {
  name: string;
  inviteCode: string;
}

const createWorkspace = ({ name, inviteCode }: WorkspaceDraft) =>
  Effect.flatMap(APIClient, (client) => {
    const payload = new FormData();
    payload.append("name", name.trim());
    if (inviteCode.trim()) payload.append("inviteCode", inviteCode.trim());
    return client.Workspaces.createWorkspace({ payload });
  }).pipe(
    Effect.map(Either.right),
    Effect.catchTags({
      InviteCodeInvalidError: ({ reason }) =>
        Effect.succeed(Either.left<InviteCodeProblem>(reason)),
      WorkspaceAccessRequiredError: () =>
        Effect.succeed(Either.left<InviteCodeProblem>("required")),
    }),
  );

export const useCreateWorkspace = (onCreated?: () => void) => {
  const { data: session, refetch: refetchSession } = auth.useSession();
  const { refetch: refetchOrganizations } = auth.useListOrganizations();
  const userId = session?.user.id;
  const access = useQuery(workspaceAccessQueryOptions(userId ?? ""));
  const [inviteCode, setInviteCode] = useState(readPendingInviteCode);
  const [asked, setAsked] = useState(false);
  const [problem, setProblem] = useState<InviteCodeProblem>();
  const showInviteCode = asked || access.data === false;
  const missingInviteCode = showInviteCode && !inviteCode.trim();

  const mutation = useMutation({
    mutationKey: ["onboarding", "workspace"],
    mutationFn: async (name: string) => {
      const created = await ReintersectClientRuntime.runPromise(
        createWorkspace({ name, inviteCode: showInviteCode ? inviteCode : "" }),
      );
      if (Either.isLeft(created)) {
        setAsked(true);
        setProblem(created.left);
        return;
      }
      if (userId) markOnboardingSetupPending(userId);
      const { error } = await auth.organization.setActive({ organizationId: created.right.id });
      if (error) throw error;
      haptics.success();
      await clearPendingInviteCode();
      onCreated?.();
      await Promise.all([refetchSession(), refetchOrganizations()]);
    },
    onError: (cause) => captureException(cause),
  });

  const create = (name: string) => {
    if (!name.trim() || missingInviteCode || mutation.isPending) return;
    mutation.mutate(name);
  };

  return {
    create,
    isPending: mutation.isPending,
    failed: mutation.isError,
    missingInviteCode,
    inviteCode: {
      visible: showInviteCode,
      value: inviteCode,
      error: problem === undefined ? undefined : INVITE_CODE_PROBLEM_COPY[problem](),
      onChange: (next: string) => {
        setInviteCode(next);
        setProblem(undefined);
      },
    },
  };
};
