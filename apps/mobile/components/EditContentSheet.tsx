import type { MobileEditabilityReason } from "@reintersect/tiptap/enriched";
import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { analyzeMobileEditability } from "@reintersect/tiptap/enriched";
import * as Sentry from "@sentry/react-native";
import { createContext, useContext, useRef, useState } from "react";
import { ScrollView } from "react-native";
import { EditSheetBody } from "@/components/EditSheetBody";
import { BlockedEditSheet } from "@/components/editor/BlockedEditSheet";
import { NativeSheet } from "@/components/native/NativeSheet";
import { showToast } from "@/lib/toast";

export interface EditResult {
  content: JSONContent;
  title: string;
}

export interface EditContentRequest {
  content: JSONContent | null | undefined;
  title?: string;
  heading: string;
  placeholder?: string;
  webPath: string;
  unsaved?: boolean;
  onSave: (result: EditResult) => Promise<void>;
}

interface EditContentSheetValue {
  present: (request: EditContentRequest) => void;
}

const EditContentSheetContext = createContext<EditContentSheetValue | null>(null);

export const useEditContentSheet = (): EditContentSheetValue => {
  const value = useContext(EditContentSheetContext);
  if (!value) throw new Error("useEditContentSheet must be used within EditContentSheetProvider");
  return value;
};

export type EditSession =
  | {
      readonly kind: "edit";
      readonly key: number;
      readonly request: EditContentRequest;
      readonly body: JSONContent;
      readonly trailingAttachments: readonly JSONContent[];
    }
  | {
      readonly kind: "blocked";
      readonly key: number;
      readonly request: EditContentRequest;
      readonly reasons: readonly MobileEditabilityReason[];
    };

const EMPTY_DOC: JSONContent = { content: [], type: "doc" };

export const EditContentSheetProvider = ({ children }: { children: ReactNode }) => {
  const sessionKeyRef = useRef(0);
  const openKeyRef = useRef<number | null>(null);
  const [session, setSession] = useState<EditSession | null>(null);

  const present = (request: EditContentRequest) => {
    sessionKeyRef.current += 1;
    const key = sessionKeyRef.current;
    openKeyRef.current = key;
    const analysis = analyzeMobileEditability(request.content ?? EMPTY_DOC);

    if (analysis.editable) {
      setSession({
        body: analysis.body,
        key,
        kind: "edit",
        request,
        trailingAttachments: analysis.trailingAttachments,
      });
      return;
    }
    setSession({ key, kind: "blocked", reasons: analysis.reasons, request });
  };

  const close = () => {
    openKeyRef.current = null;
    setSession(null);
  };

  const restore = (request: EditContentRequest, result: EditResult) => {
    if (openKeyRef.current !== null) {
      showToast({ kind: "error", title: m.mobile_edit_save_failed() });
      return;
    }
    showToast({
      kind: "error",
      title: m.mobile_edit_save_failed(),
      detail: m.composer_save_draft_failed_description(),
    });
    present({
      ...request,
      unsaved: true,
      content: result.content,
      ...(request.title === undefined ? {} : { title: result.title }),
    });
  };

  const save = (result: EditResult) => {
    if (session?.kind !== "edit" || openKeyRef.current !== session.key) return;
    const { request } = session;
    close();
    void request.onSave(result).catch((error: unknown) => {
      Sentry.captureException(error);
      restore(request, result);
    });
  };

  return (
    <EditContentSheetContext.Provider value={{ present }}>
      {children}
      {session?.kind === "edit" ? (
        <EditSheetBody key={session.key} session={session} onSaved={save} onCancel={close} />
      ) : null}
      {session?.kind === "blocked" ? (
        <NativeSheet
          visible
          title={m.mobile_editor_blockededitsheet_edit_on_the_web()}
          surface="grouped"
          onClose={close}
          cancel={{ label: m.common_actions_cancel(), onPress: close, testID: "blockedEditCancel" }}
        >
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            contentContainerClassName="px-5 pt-4 pb-10"
          >
            <BlockedEditSheet
              reasons={session.reasons}
              webPath={session.request.webPath}
              onDismiss={close}
            />
          </ScrollView>
        </NativeSheet>
      ) : null}
    </EditContentSheetContext.Provider>
  );
};
