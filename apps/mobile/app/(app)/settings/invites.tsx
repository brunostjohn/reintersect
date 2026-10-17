import { Redirect, useLocalSearchParams } from "expo-router";
import { pendingInvitesParams } from "@/components/settings/members/membersFilters";

export default function InvitesSettingsScreen() {
  const params = useLocalSearchParams<{ invite?: string; landing?: string; circle?: string }>();

  return (
    <Redirect href={{ pathname: "/settings/members", params: pendingInvitesParams(params) }} />
  );
}
