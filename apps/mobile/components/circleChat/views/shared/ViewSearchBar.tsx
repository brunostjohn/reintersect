import type { RefObject } from "react";
import type { SearchBarCommands } from "react-native-screens";
import { Stack } from "expo-router";

export interface ViewSearchBarProps {
  searchRef: RefObject<SearchBarCommands | null>;
  placeholder: string;
  onChangeText: (text: string) => void;
}

export const ViewSearchBar = ({ searchRef, placeholder, onChangeText }: ViewSearchBarProps) => (
  <Stack.SearchBar
    ref={searchRef}
    placeholder={placeholder}
    autoCapitalize="none"
    hideNavigationBar={false}
    hideWhenScrolling={false}
    onChangeText={(event) => onChangeText(event.nativeEvent.text)}
    onCancelButtonPress={() => onChangeText("")}
  />
);
