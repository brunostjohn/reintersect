import type { FileActions } from "./types";
import { m } from "@reintersect/copy/messages";
import { Stack, useRouter } from "expo-router";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { useIsPreviousRoute } from "./previousRoute";

const AGENT_CONVERSATION_ROUTE = "agent/[id]";

export interface FileToolbarProps {
  ready: boolean;
  actions: FileActions;
  agentConversationId: string | null;
}

export const FileToolbar = ({ ready, actions, agentConversationId }: FileToolbarProps) => {
  const router = useRouter();
  const isPreviousRoute = useIsPreviousRoute();
  const origin =
    agentConversationId !== null &&
    !isPreviousRoute({ name: AGENT_CONVERSATION_ROUTE, id: agentConversationId })
      ? agentConversationId
      : null;

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        icon={NATIVE_ICONS.share}
        iconRenderingMode="template"
        accessibilityLabel={m.common_actions_share()}
        disabled={!ready || actions.sharing}
        onPress={actions.share}
      />
      <Stack.Toolbar.Menu
        disabled={!ready}
        icon={NATIVE_ICONS.ellipsis}
        iconRenderingMode="template"
        accessibilityLabel={m.common_a11y_more_options()}
      >
        <Stack.Toolbar.MenuAction
          icon={NATIVE_ICONS["link-2"]}
          iconRenderingMode="template"
          onPress={actions.copyLink}
        >
          {m.editor_file_copy_share_link()}
        </Stack.Toolbar.MenuAction>
        <Stack.Toolbar.MenuAction
          icon={NATIVE_ICONS["external-link"]}
          iconRenderingMode="template"
          onPress={actions.openInBrowser}
        >
          {m.mobile_file_open_original()}
        </Stack.Toolbar.MenuAction>
        <Stack.Toolbar.MenuAction
          hidden={origin === null}
          icon={NATIVE_ICONS.bot}
          iconRenderingMode="template"
          onPress={() => {
            if (origin !== null) router.push({ pathname: "/agent/[id]", params: { id: origin } });
          }}
        >
          {m.editor_provenance_open_conversation()}
        </Stack.Toolbar.MenuAction>
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
};
