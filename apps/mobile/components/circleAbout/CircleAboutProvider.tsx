import type { ReactNode } from "react";
import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { CircleAboutRequest } from "./types";
import { m } from "@reintersect/copy/messages";
import { createContext, useContext, useMemo, useState } from "react";
import { BookmarkEditorSheet } from "@/components/circles/BookmarkEditorSheet";
import { CircleAddMemberSheet } from "@/components/circles/CircleAddMemberSheet";
import { useAddCircleMembers } from "@/components/circles/settings/useAddCircleMembers";
import { useCardSheet } from "@/components/profileCard/useCardSheet";
import { CircleAboutSheet } from "./CircleAboutSheet";

export interface CircleAboutValue {
  readonly open: (request: CircleAboutRequest) => void;
}

interface BookmarkEditorState {
  readonly slug: string;
  readonly teamId: string;
  readonly mode: BookmarkEditorMode;
}

const CircleAboutContext = createContext<CircleAboutValue | null>(null);

export const useCircleAbout = () => {
  const value = useContext(CircleAboutContext);

  if (!value) throw new Error("useCircleAbout must be used within CircleAboutProvider");

  return value;
};

export interface CircleAboutProviderProps {
  children: ReactNode;
}

export const CircleAboutProvider = ({ children }: CircleAboutProviderProps) => {
  const { open, sheet } = useCardSheet<CircleAboutRequest>();
  const value = useMemo((): CircleAboutValue => ({ open }), [open]);
  const addMembers = useAddCircleMembers();
  const [editor, setEditor] = useState<BookmarkEditorState | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  return (
    <CircleAboutContext.Provider value={value}>
      {children}
      {sheet === null ? null : (
        <CircleAboutSheet
          key={sheet.key}
          slug={sheet.request.slug}
          from={sheet.request.from ?? "header"}
          open={sheet.open}
          onClose={sheet.onClose}
          onDismiss={sheet.onDismiss}
          closeThen={sheet.closeThen}
          onBookmarkEditor={(mode, teamId) => setEditor({ mode, slug: sheet.request.slug, teamId })}
          onAddMember={() => setAdding(sheet.request.slug)}
        />
      )}
      {editor === null ? null : (
        <BookmarkEditorSheet
          teamId={editor.teamId}
          slug={editor.slug}
          mode={editor.mode}
          onClose={() => setEditor(null)}
        />
      )}
      {adding === null ? null : (
        <CircleAddMemberSheet
          visible
          title={m.circles_actions_add_members()}
          circleSlug={adding}
          onConfirm={(memberIds) => {
            setAdding(null);
            addMembers(adding, memberIds);
          }}
          onClose={() => setAdding(null)}
        />
      )}
    </CircleAboutContext.Provider>
  );
};
