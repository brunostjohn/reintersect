import { useEffect, useState } from "react";

export interface DraftField {
  value: string;
  onChange: (text: string) => void;
  dirty: boolean;
  acknowledge: (value: string) => void;
  revert: (submitted: string) => void;
}

export const useDraftField = (saved: string | null | undefined): DraftField => {
  const [draft, setDraft] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState<string | null>(null);
  const value = draft ?? saved ?? "";
  const dirty = draft !== null && value.trim() !== (saved ?? "") && value.trim() !== acknowledged;

  useEffect(() => {
    if (draft === null || acknowledged === null) return;
    if (draft.trim() !== acknowledged || draft.trim() !== (saved ?? "")) return;
    setDraft(null);
    setAcknowledged(null);
  }, [acknowledged, draft, saved]);

  return {
    dirty,
    onChange: (text) => {
      setDraft(text);
      setAcknowledged(null);
    },
    acknowledge: setAcknowledged,
    revert: (submitted) => {
      setDraft((current) => (current?.trim() === submitted ? null : current));
      setAcknowledged((current) => (current === submitted ? null : current));
    },
    value,
  };
};
