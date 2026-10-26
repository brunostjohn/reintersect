import type { ActivityDetailBodyProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { KeyRound } from "lucide-react-native";
import { Icon } from "@/components/native/Icon";
import {
  ActivityDetailAction,
  ActivityDetailFact,
  ActivityDetailFrame,
  detailStatus,
} from "./ActivityDetailFrame";
import { modelAccountSettingsHref } from "./activityHref";

export const ActivityModelAccountBody = ({ entry, onOpen }: ActivityDetailBodyProps) => {
  const shared = entry.target === "shared";
  const [accounts, accountDetails] = useQuery(!shared && queries.modelPool.workspaceAccounts());
  const [shares, shareDetails] = useQuery(shared && queries.modelPool.shares());
  const account = shared
    ? shares?.find(({ authId }) => authId === entry.subjectId)?.auth
    : accounts?.find(({ id }) => id === entry.subjectId);
  const details = shared ? shareDetails : accountDetails;
  const reconnected = account !== undefined && account.refreshFailedAt == null;

  return (
    <ActivityDetailFrame
      kind="modelAccount"
      status={detailStatus(account !== undefined, details)}
      missing={m.activity_model_account_missing()}
      onRetry={details.type === "error" ? details.retry : undefined}
      statement={
        reconnected || account === undefined
          ? null
          : m.activity_model_account_statement({ provider: account.provider })
      }
      context={reconnected ? null : m.activity_model_account_context()}
      handled={reconnected ? m.activity_integration_reconnected() : null}
      facts={
        account?.accountEmail ? (
          <ActivityDetailFact lead={<Icon icon={KeyRound} size={14} />}>
            {account.accountEmail}
          </ActivityDetailFact>
        ) : undefined
      }
      actions={
        account === undefined || reconnected ? null : (
          <ActivityDetailAction
            testID="activityModelAccountReconnect"
            primary
            label={m.activity_integration_reconnect()}
            onPress={() => onOpen(modelAccountSettingsHref(entry))}
          />
        )
      }
    />
  );
};
