import { createContext, useContext, useEffect, useRef, useState } from "react";

export interface MenuTouchClaims {
  readonly claim: () => () => void;
}

export interface MenuTouchClaimsOptions {
  readonly parent: MenuTouchClaims | null;
  readonly onClaimedChange: (claimed: boolean) => void;
}

export const createMenuTouchClaims = ({ parent, onClaimedChange }: MenuTouchClaimsOptions) => {
  const active = new Map<symbol, (() => void) | undefined>();

  return {
    claim: () => {
      const token = Symbol("menuTouchClaim");

      active.set(token, parent?.claim());
      if (active.size === 1) onClaimedChange(true);

      return () => {
        const releaseParent = active.get(token);

        if (!active.delete(token)) return;

        releaseParent?.();
        if (active.size === 0) onClaimedChange(false);
      };
    },
    clear: () => {
      if (active.size === 0) return;

      for (const releaseParent of active.values()) releaseParent?.();
      active.clear();
      onClaimedChange(false);
    },
  };
};

export const MenuTouchClaimContext = createContext<MenuTouchClaims | null>(null);

export const useMenuTriggerClaims = (resetKey: string | symbol) => {
  const parent = useContext(MenuTouchClaimContext);
  const [claimed, setClaimed] = useState(false);
  const [claims] = useState(() => createMenuTouchClaims({ parent, onClaimedChange: setClaimed }));
  const claimsFor = useRef(resetKey);

  useEffect(() => {
    if (claimsFor.current === resetKey) return;

    claimsFor.current = resetKey;
    claims.clear();
  }, [claims, resetKey]);

  return { claimed, claims };
};

export const useMenuTouchClaim = () => {
  const claims = useContext(MenuTouchClaimContext);
  const release = useRef<(() => void) | null>(null);

  useEffect(() => () => release.current?.(), []);

  const end = () => {
    release.current?.();
    release.current = null;
  };

  return {
    onPressIn: () => {
      end();
      release.current = claims?.claim() ?? null;
    },
    onPressOut: end,
  };
};
