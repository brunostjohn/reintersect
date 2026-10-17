import { useState } from "react";

export const useReactionActorsSheet = () => {
  const [open, setOpen] = useState(false);
  const [emoji, setEmoji] = useState<string | null>(null);

  return {
    show: (selected?: string) => {
      setEmoji(selected ?? null);
      setOpen(true);
    },
    sheet: { open, emoji, onSelect: setEmoji, onClose: () => setOpen(false) },
  };
};
