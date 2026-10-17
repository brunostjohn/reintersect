import type { EnvironmentVariableItem } from "@/components/settings/agents/environmentVariableItems";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useMutation } from "@tanstack/react-query";
import { Effect, Match } from "effect";
import { Plus } from "lucide-react-native";
import { memo, useState } from "react";
import { CardCell } from "@/components/lists/CardCell";
import { Icon } from "@/components/native/Icon";
import { ActionMenuRow } from "@/components/settings/agents/ActionMenuRow";
import { AgentSettingsUnavailable } from "@/components/settings/agents/AgentSettingsUnavailable";
import { EnvironmentVariableEditor } from "@/components/settings/agents/EnvironmentVariableEditor";
import { environmentVariableItems } from "@/components/settings/agents/environmentVariableItems";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsList } from "@/components/settings/SettingsList";
import { SettingsFooter, SettingsSectionLabel } from "@/components/settings/SettingsScaffold";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMe } from "@/hooks/useMe";
import { confirmDestructive } from "@/lib/confirm";
import { eq } from "@/lib/effect/client";
import { AgentEnvironmentVariablesRPCClient } from "@/lib/effect/rpc";

const VARIABLE_LIMIT = 100;

interface AgentEnvironmentVariablesProps {
  workspace?: boolean;
}

interface VariableInput {
  readonly id?: string;
  readonly key: string;
  readonly replacementValue?: string;
}

interface EditorTarget {
  readonly id?: string;
  readonly key?: string;
}

const editorTitle = (editor: EditorTarget | null) => {
  if (editor === null) return m.common_labels_environment_variables();
  return editor.key === undefined
    ? m.mobile_settings_env_var_new_title()
    : m.mobile_settings_env_var_edit_title();
};

interface StoredVariable {
  readonly id: string;
  readonly key: string;
}

interface VariableCellProps {
  item: EnvironmentVariableItem<StoredVariable>;
  onRetry: () => void;
  onEdit: (variable: StoredVariable) => void;
  onDelete: (variable: StoredVariable) => void;
  onAdd: () => void;
}

const VariableCellView = ({ item, onRetry, onEdit, onDelete, onAdd }: VariableCellProps) => (
  <CardCell edge={item.edge} divided>
    {Match.value(item).pipe(
      Match.discriminatorsExhaustive("kind")({
        failed: () => (
          <SettingsMessageRow
            tone="destructive"
            title={m.settings_agents_env_vars_load_failed()}
            actionLabel={m.common_actions_try_again()}
            onAction={onRetry}
          />
        ),
        variable: ({ variable }) => (
          <ActionMenuRow
            title={variable.key}
            subtitle={m.settings_agents_env_vars_value_hidden()}
            separator={false}
            menuLabel={m.settings_agents_env_vars_edit_label({ key: variable.key })}
            onPress={() => onEdit(variable)}
            items={[
              {
                label: m.common_actions_edit(),
                onPress: () => onEdit(variable),
                icon: "pencil",
              },
              {
                destructive: true,
                label: m.settings_agents_env_vars_delete_confirm(),
                onPress: () => onDelete(variable),
                icon: "trash",
              },
            ]}
          />
        ),
        add: () => (
          <SettingsItem
            testID="agentVariableAddButton"
            size="regular"
            tone="label"
            title={m.settings_agents_env_vars_empty_add()}
            leading={<Icon icon={Plus} size={16} tone="label" />}
            leadingWidth={20}
            separator={false}
            onPress={onAdd}
          />
        ),
      }),
    )}
  </CardCell>
);

const VariableCell = memo(VariableCellView);

interface VariablesContentProps extends AgentEnvironmentVariablesProps {
  onRetry: () => void;
}

const VariablesContent = ({ workspace = false, onRetry }: VariablesContentProps) => {
  const { isAdminOrOwner } = useMe();
  const [personal, personalDetails] = useQuery(
    !workspace && queries.agentEnvironmentVariables.personal({}),
  );
  const [shared, sharedDetails] = useQuery(
    workspace && isAdminOrOwner && queries.agentEnvironmentVariables.workspace({}),
  );
  const variables = workspace ? shared : personal;
  const details = workspace ? sharedDetails : personalDetails;
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const agentNoun = useAgentNoun();
  const nounPlural = agentNoun.lowerPlural;

  const save = useMutation(
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* ({ id, key, replacementValue }: VariableInput) {
        const client = yield* AgentEnvironmentVariablesRPCClient;
        if (id) {
          return yield* client.UpdateAgentEnvironmentVariable({
            id,
            key,
            ...(replacementValue ? { replacementValue } : {}),
          });
        }
        return yield* client.CreateAgentEnvironmentVariable({
          scope: workspace ? "workspace" : "personal",
          key,
          value: replacementValue ?? "",
        });
      }),
      onSuccess: () => {
        setEditor(null);
        setFailure(null);
      },
      onError: () => setFailure(m.settings_agents_env_vars_save_failed()),
    }),
  );

  const remove = useMutation(
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (id: string) {
        const client = yield* AgentEnvironmentVariablesRPCClient;
        return yield* client.DeleteAgentEnvironmentVariable({ id });
      }),
      onError: () => setFailure(m.settings_agents_env_vars_delete_failed()),
      onSuccess: () => setFailure(null),
    }),
  );

  if (workspace && !isAdminOrOwner) {
    return <AgentSettingsUnavailable title={m.common_labels_environment_variables()} />;
  }

  const ready = details.type === "complete" || (variables?.length ?? 0) > 0;
  const count = variables?.length ?? 0;
  const showList = details.type === "error" || count > 0 || editor === null;
  const requestDelete = (variable: { id: string; key: string }) =>
    confirmDestructive({
      title: m.settings_agents_env_vars_delete_title({ key: variable.key }),
      message: m.settings_agents_env_vars_delete_description({
        nounPlural,
        nounTitlePlural: agentNoun.titlePlural,
      }),
      confirmLabel: m.settings_agents_env_vars_delete_confirm(),
      onConfirm: () => remove.mutate(variable.id),
    });
  const openEditor = (target: { id?: string; key?: string }) => {
    setFailure(null);
    setEditor(target);
  };

  const editVariable = (variable: StoredVariable) =>
    openEditor({ id: variable.id, key: variable.key });

  const addVariable = () => openEditor({});

  const items = environmentVariableItems({
    shown: showList,
    failed: details.type === "error",
    variables: variables ?? [],
    canAdd: ready && count < VARIABLE_LIMIT && editor === null,
  });

  return (
    <SettingsList
      testID={workspace ? "workspaceAgentVariablesScreen" : "personalAgentVariablesScreen"}
      title={editorTitle(editor)}
      header={
        <>
          {editor ? (
            <EnvironmentVariableEditor
              key={editor.id ?? "new"}
              currentKey={editor.key}
              workspace={workspace}
              existingKeys={(variables ?? []).map((variable) => variable.key)}
              failure={failure}
              pending={save.isPending}
              onClose={() => {
                setEditor(null);
                setFailure(null);
              }}
              onSave={(input) => save.mutate({ ...input, id: editor.id })}
            />
          ) : null}
          {showList ? (
            <SettingsSectionLabel>
              {workspace
                ? m.settings_agents_env_vars_workspace_heading()
                : m.settings_agents_env_vars_personal_heading()}
            </SettingsSectionLabel>
          ) : null}
        </>
      }
      items={items}
      renderItem={(item) => (
        <VariableCell
          item={item}
          onRetry={onRetry}
          onEdit={editVariable}
          onDelete={requestDelete}
          onAdd={addVariable}
        />
      )}
      footer={
        <>
          {showList ? (
            <SettingsFooter>
              {workspace
                ? m.settings_agents_env_vars_workspace_scope_description({ nounPlural })
                : m.settings_agents_env_vars_personal_scope_description({ nounPlural })}
            </SettingsFooter>
          ) : null}
          {failure && editor === null ? (
            <Text className="mx-4 mt-2 text-destructive text-sm">{failure}</Text>
          ) : null}
        </>
      }
    />
  );
};

export const AgentEnvironmentVariables = ({
  workspace = false,
}: AgentEnvironmentVariablesProps) => {
  const [retry, setRetry] = useState(0);
  return (
    <VariablesContent
      key={retry}
      workspace={workspace}
      onRetry={() => setRetry((current) => current + 1)}
    />
  );
};
