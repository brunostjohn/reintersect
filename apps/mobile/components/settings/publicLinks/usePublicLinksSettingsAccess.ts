import { useRouter } from "expo-router";
import { useEffect } from "react";
import { usePublicLinksFlag } from "@/hooks/publicLinks/usePublicLinksFlag";
import { useMe } from "@/hooks/useMe";

type PublicLinksSettingsScope = "personal" | "workspace";

interface SettingsAccessOptions {
  readonly scope: PublicLinksSettingsScope;
  readonly flag: { readonly enabled: boolean; readonly resolved: boolean };
  readonly roleKnown: boolean;
  readonly isAdminOrOwner: boolean;
}

const settingsAccess = ({ scope, flag, roleKnown, isAdminOrOwner }: SettingsAccessOptions) => {
  if (!flag.resolved) return "loading";
  if (!flag.enabled) return "blocked";
  if (scope === "personal") return "allowed";
  if (!roleKnown) return "loading";

  return isAdminOrOwner ? "allowed" : "blocked";
};

export const usePublicLinksSettingsAccess = (scope: PublicLinksSettingsScope) => {
  const router = useRouter();
  const flag = usePublicLinksFlag();
  const { me, isAdminOrOwner } = useMe();

  const access = settingsAccess({ scope, flag, roleKnown: me !== undefined, isAdminOrOwner });

  useEffect(() => {
    if (access === "blocked") router.dismissTo("/settings");
  }, [access, router]);

  return access === "allowed";
};
