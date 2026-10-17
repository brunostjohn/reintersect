import type { NativeSheetChromeProps } from "@/components/native/types";
import { Search } from "lucide-react-native";
import { useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { EmojiPickerProvider } from "@/components/emoji/EmojiPickerProvider";
import { Icon } from "@/components/native/Icon";
import { SheetHeader } from "@/components/native/SheetHeader";
import { TextField } from "@/components/native/TextField";
import { ProvenanceSheetScope } from "@/components/ProvenanceSheet";
import { IdentityCardsProvider } from "@/components/profileCard/IdentityCardsProvider";

export interface NativeSheetProps extends NativeSheetChromeProps {
  visible: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  dismissible?: boolean;
}

const SheetChrome = ({ title, cancel, confirm, search, children }: NativeSheetChromeProps) => {
  const [query, setQuery] = useState("");

  return (
    <View className="flex-1 bg-elevated">
      <SheetHeader title={title} cancel={cancel} confirm={confirm} />
      {search ? (
        <View className="px-4 pt-2 pb-1">
          <TextField
            value={query}
            placeholder={search.placeholder}
            accessibilityRole="search"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
            containerClassName="rounded-full"
            leading={<Icon icon={Search} size={16} tone="secondary" />}
            onChangeText={(text) => {
              setQuery(text);
              search.onChangeText(text);
            }}
          />
        </View>
      ) : null}
      {children}
    </View>
  );
};

export const NativeSheet = ({
  visible,
  onClose,
  onDismiss,
  dismissible = true,
  ...chrome
}: NativeSheetProps) => (
  <Modal
    visible={visible}
    animationType="slide"
    presentationStyle="pageSheet"
    allowSwipeDismissal={dismissible}
    onRequestClose={onClose}
    onDismiss={onDismiss}
  >
    <GestureHandlerRootView style={styles.fill}>
      <EmojiPickerProvider>
        <ProvenanceSheetScope>
          <IdentityCardsProvider>
            <SheetChrome {...chrome} />
          </IdentityCardsProvider>
        </ProvenanceSheetScope>
      </EmojiPickerProvider>
    </GestureHandlerRootView>
  </Modal>
);

const styles = StyleSheet.create({ fill: { flex: 1 } });
