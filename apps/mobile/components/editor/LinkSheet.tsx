import { m } from "@reintersect/copy/messages";
import { useState } from "react";
import { View } from "react-native";
import { FormField } from "@/components/native/FormField";
import { GlassSheet } from "@/components/native/GlassSheet";
import { SheetHeader } from "@/components/native/SheetHeader";
import { TextField } from "@/components/native/TextField";

export interface LinkSheetContext {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface LinkSheetSession {
  readonly key: number;
  readonly context: LinkSheetContext;
}

export interface LinkSheetSubmit {
  readonly text: string;
  readonly url: string;
}

const GLASS_FIELD = "border-foreground/10 bg-foreground/5";

const URL_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

interface LinkSheetBodyProps {
  readonly context: LinkSheetContext;
  readonly onSubmit: (link: LinkSheetSubmit) => void;
  readonly onClose: () => void;
}

const LinkSheetBody = ({ context, onSubmit, onClose }: LinkSheetBodyProps) => {
  const [open, setOpen] = useState(true);
  const [text, setText] = useState(context.text);
  const [url, setUrl] = useState("");
  const trimmedUrl = url.trim();
  const close = () => setOpen(false);

  const submit = () => {
    if (!trimmedUrl.length) return;
    const href = URL_SCHEME.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
    onSubmit({ text: text.trim() || href, url: href });
    close();
  };

  return (
    <GlassSheet open={open} onClose={close} onDismiss={onClose} testID="linkSheet">
      <View className="pb-4">
        <SheetHeader
          title={m.mobile_editor_linksheet_add_link()}
          cancel={{
            label: m.common_actions_cancel(),
            accessibilityLabel: m.mobile_editor_linksheet_cancel_link(),
            onPress: close,
            testID: "linkSheetCancel",
          }}
          confirm={{
            label: m.common_actions_add(),
            accessibilityLabel: m.mobile_editor_linksheet_insert_link(),
            onPress: submit,
            disabled: trimmedUrl.length === 0,
            testID: "linkSheetSave",
          }}
        />
        <FormField label={m.mobile_editor_linksheet_link_text()} className="mt-2">
          <TextField
            testID="linkSheetText"
            containerClassName={GLASS_FIELD}
            value={text}
            onChangeText={setText}
            placeholder={m.mobile_editor_linksheet_link_text()}
            accessibilityLabel={m.mobile_editor_linksheet_link_text()}
            returnKeyType="default"
          />
        </FormField>
        <FormField label={m.editor_link_url_label()}>
          <TextField
            testID="linkSheetUrl"
            containerClassName={GLASS_FIELD}
            value={url}
            onChangeText={setUrl}
            placeholder="https://example.com"
            accessibilityLabel={m.editor_link_url_label()}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            keyboardType="url"
            returnKeyType="default"
            onSubmitEditing={submit}
          />
        </FormField>
      </View>
    </GlassSheet>
  );
};

export interface LinkSheetProps {
  readonly session: LinkSheetSession | null;
  readonly onSubmit: (link: LinkSheetSubmit) => void;
  readonly onClose: () => void;
}

export const LinkSheet = ({ session, onSubmit, onClose }: LinkSheetProps) =>
  session === null ? null : (
    <LinkSheetBody
      key={session.key}
      context={session.context}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  );
