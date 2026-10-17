import type { SearchBarCommands } from "react-native-screens";
import type { ApiKeyFilters, ApiKeyRowData } from "./types";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";
import {
  SettingsListEmpty,
  SettingsListErrorRow,
  SettingsListMessage,
} from "@/components/settings/members/SettingsListStates";
import { SettingsListToolbar } from "@/components/settings/members/SettingsListToolbar";
import { SettingsVirtualList } from "@/components/settings/members/SettingsVirtualList";
import { ApiKeyListRow } from "./ApiKeyListRow";
import {
  apiKeyFilterItems,
  apiKeyFilterLabel,
  DEFAULT_API_KEY_FILTERS,
  isNarrowed,
} from "./apiKeyRows";
import { useApiKeyActions } from "./useApiKeyActions";
import { useApiKeyRows } from "./useApiKeyRows";

interface ApiKeysEmptyProps {
  loading: boolean;
  failed: boolean;
  hasKeys: boolean;
  term: string;
  onRetry: () => void;
  onClearFilters: () => void;
}

const ApiKeysEmpty = ({
  loading,
  failed,
  hasKeys,
  term,
  onRetry,
  onClearFilters,
}: ApiKeysEmptyProps) => {
  if (loading) return null;
  if (failed) {
    return (
      <View className="mx-4 mt-4 overflow-hidden rounded-xl border border-border">
        <SettingsListErrorRow message={m.settings_user_api_keys_load_failed()} onRetry={onRetry} />
      </View>
    );
  }
  if (!hasKeys) {
    return (
      <View className="mt-4">
        <SettingsListEmpty
          title={m.settings_user_api_keys_empty_title()}
          body={m.settings_user_api_keys_empty_description()}
        />
      </View>
    );
  }

  return (
    <SettingsListMessage
      title={
        term.length > 0
          ? m.settings_user_api_keys_search_empty({ query: term })
          : m.settings_user_api_keys_no_matches_title()
      }
      action={m.settings_user_api_keys_clear_filters()}
      onAction={onClearFilters}
    />
  );
};

export interface ApiKeysListProps {
  onRetry: () => void;
}

export const ApiKeysList = ({ onRetry }: ApiKeysListProps) => {
  const searchRef = useRef<SearchBarCommands>(null);
  const actions = useApiKeyActions();
  const [filters, setFilters] = useState<ApiKeyFilters>(DEFAULT_API_KEY_FILTERS);
  const { keys, visible, counts, loading, failed } = useApiKeyRows(filters);
  const searching = filters.term.length > 0;

  const clearFilters = () => {
    searchRef.current?.clearText();
    setFilters({ status: "all", access: null, term: "" });
  };

  const header = (
    <View>
      {keys.length > 0 ? (
        <SettingsListToolbar
          count={searching ? undefined : m.settings_user_api_keys_count({ count: visible.length })}
          filter={{
            testID: "apiKeysFilter",
            label: apiKeyFilterLabel(filters),
            menuLabel: m.settings_user_api_keys_filter_label(),
            active: isNarrowed(filters),
            items: apiKeyFilterItems({ filters, counts, onChange: setFilters }),
          }}
        />
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.SearchBar
        ref={searchRef}
        hideNavigationBar={false}
        hideWhenScrolling={false}
        autoCapitalize="none"
        placeholder={m.settings_user_api_keys_search_placeholder()}
        onChangeText={(event) =>
          setFilters((current) => ({ ...current, term: event.nativeEvent.text.trim() }))
        }
        onCancelButtonPress={() => setFilters((current) => ({ ...current, term: "" }))}
      />
      <SettingsVirtualList<ApiKeyRowData>
        testID="developerApiKeysScreen"
        label={m.settings_user_nav_api_keys()}
        items={visible}
        header={header}
        empty={
          <ApiKeysEmpty
            loading={loading}
            failed={failed}
            hasKeys={keys.length > 0}
            term={filters.term}
            onRetry={onRetry}
            onClearFilters={clearFilters}
          />
        }
        loadingMore={false}
        renderRow={(apiKey) => <ApiKeyListRow apiKey={apiKey} onAction={actions.confirmAction} />}
      />
    </>
  );
};
