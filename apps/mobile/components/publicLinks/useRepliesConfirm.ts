import { useState } from "react";
import { confirmMessageOf } from "./publicLinkSheetView";

interface SharedReplies {
  readonly includeReplies: boolean;
}

interface RepliesConfirmOptions {
  readonly shared: SharedReplies | undefined;
  readonly onUpdate: () => void;
  readonly onSetIncludeReplies: (includeReplies: boolean) => void;
}

export const useRepliesConfirm = ({
  shared,
  onUpdate,
  onSetIncludeReplies,
}: RepliesConfirmOptions) => {
  const [draft, setDraft] = useState(true);
  const [confirming, setConfirming] = useState<boolean | null>(null);

  const flip = (next: boolean) => {
    if (shared === undefined) setDraft(next);
    else setConfirming(next === shared.includeReplies ? null : next);
  };

  const ask = () => {
    if (shared !== undefined) setConfirming(shared.includeReplies);
  };

  const confirm = () => {
    if (shared === undefined || confirming === null) return;

    if (confirming === shared.includeReplies) onUpdate();
    else onSetIncludeReplies(confirming);
    setConfirming(null);
  };

  return {
    draft,
    checked: confirming ?? shared?.includeReplies ?? draft,
    message:
      shared === undefined
        ? null
        : confirmMessageOf({ includeReplies: shared.includeReplies, confirmReplies: confirming }),
    flip,
    ask,
    confirm,
    cancel: () => setConfirming(null),
  };
};
