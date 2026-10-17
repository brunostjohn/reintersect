import { useEffect, useState } from "react";

const CARD_PRESENT_CAP_MS = 150;

export interface CardPresentOptions {
  readonly open: boolean;
  readonly known: boolean;
}

export const useCardPresent = ({ open, known }: CardPresentOptions) => {
  const [settled, setSettled] = useState(known);
  const [capped, setCapped] = useState(false);

  if (known && !settled) setSettled(true);

  useEffect(() => {
    if (!open || settled || capped) return;

    const timer = setTimeout(() => setCapped(true), CARD_PRESENT_CAP_MS);

    return () => clearTimeout(timer);
  }, [open, settled, capped]);

  return open && (settled || capped);
};
