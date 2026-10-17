import { useCallback, useRef, useState } from "react";
import { readRouteSnapshot, useRouteSelector } from "@/lib/routeSnapshot";

interface ShownCard<Request> {
  readonly key: number;
  readonly pathname: string;
  readonly request: Request;
}

export const useCardSheet = <Request>() => {
  const [shown, setShown] = useState<ShownCard<Request> | null>(null);
  const [visible, setVisible] = useState(false);
  const afterDismiss = useRef<(() => void) | null>(null);
  const onShownRoute = useRouteSelector(({ pathname }) => shown?.pathname === pathname);

  const open = useCallback((request: Request) => {
    const { pathname } = readRouteSnapshot();

    afterDismiss.current = null;
    setShown((current) => ({ key: (current?.key ?? 0) + 1, pathname, request }));
    setVisible(true);
  }, []);

  const closeThen = (next: () => void) => {
    afterDismiss.current = next;
    setVisible(false);
  };

  const sheet =
    shown === null
      ? null
      : {
          key: shown.key,
          request: shown.request,
          open: visible && onShownRoute,
          onClose: () => setVisible(false),
          closeThen,
          onDismiss: () => {
            const next = afterDismiss.current;

            afterDismiss.current = null;
            setShown((current) => (current?.key === shown.key ? null : current));
            next?.();
          },
        };

  return { open, sheet };
};
