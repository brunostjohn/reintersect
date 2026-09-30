import type { AccountLabel } from "./accountUsage";
import type { ProviderRow } from "./providerRow";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { providerDisplayName } from "./providerRow";

export const accountIdentity = (row: ProviderRow, label: AccountLabel | null) => {
  const accountName = row.accountEmail ?? providerDisplayName(row.provider);
  const kindLabel = Match.value(label).pipe(
    Match.when({ kind: "personal" }, () => m.settings_agents_account_personal()),
    Match.when({ kind: "organization" }, ({ name }) => name ?? m.settings_agents_account_work()),
    Match.orElse(() => null),
  );

  return {
    accountName,
    kindLabel,
    accessibleName:
      kindLabel === null
        ? accountName
        : m.settings_agents_account_with_label({ account: accountName, label: kindLabel }),
  };
};
