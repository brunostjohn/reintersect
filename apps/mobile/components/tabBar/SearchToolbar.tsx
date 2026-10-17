import type { SearchBarCommands } from "react-native-screens";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useEffect, useRef } from "react";
import { noteSearchFieldFocus } from "@/components/search/searchFieldFocus";
import { useSearchChannel, useSearchChrome } from "@/components/tabBar/SearchChrome";
import { SEARCH_TOOLBAR_SPACER } from "@/components/tabBar/searchMorphFrames";
import { useLastTab, useReturnIcon } from "@/components/tabBar/TabBarProvider";
import { BAR_TAB_DESTINATIONS, useTabDestinations } from "@/components/tabBar/useTabDestinations";

export interface SearchToolbarProps {
  readonly onChangeText: (text: string) => void;
  readonly onCancel: () => void;
}

export const SearchToolbar = ({ onChangeText, onCancel }: SearchToolbarProps) => {
  const searchRef = useRef<SearchBarCommands>(null);
  const search = useSearchChannel();
  const lastTab = useLastTab();
  const returnTab = useTabDestinations()[BAR_TAB_DESTINATIONS[lastTab]];
  const returnIcon = useReturnIcon();

  const fieldReady = useSearchChrome(searchRef);

  useEffect(() => () => noteSearchFieldFocus(false), []);

  const remember = (text: string) => {
    if (search) search.current.query = text;
  };

  return (
    <>
      {fieldReady ? (
        <Stack.SearchBar
          ref={searchRef}
          hideNavigationBar={false}
          hideWhenScrolling={false}
          placeholder={m.common_actions_search()}
          autoCapitalize="none"
          onFocus={() => noteSearchFieldFocus(true)}
          onBlur={() => noteSearchFieldFocus(false)}
          onChangeText={(event) => {
            remember(event.nativeEvent.text);
            onChangeText(event.nativeEvent.text);
          }}
          onCancelButtonPress={() => {
            remember("");
            onCancel();
          }}
        />
      ) : null}
      <Stack.Toolbar placement="bottom">
        <Stack.Toolbar.Button
          image={returnIcon}
          iconRenderingMode="template"
          accessibilityLabel={returnTab.label}
          onPress={() => search?.current.exit?.()}
        />
        <Stack.Toolbar.Spacer width={SEARCH_TOOLBAR_SPACER} />
        <Stack.Toolbar.SearchBarSlot />
      </Stack.Toolbar>
    </>
  );
};
