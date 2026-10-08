import type { SettingsRowProps } from "@/components/settings/SettingsScaffold";
import { Fragment } from "react";
import { View } from "react-native";
import {
  SettingsCard,
  SettingsFooter,
  SettingsGroupLabel,
  SettingsRow,
  SettingsRowDivider,
} from "@/components/settings/SettingsScaffold";

export interface SettingsLink extends SettingsRowProps {
  id: string;
}

export interface SettingsLinkGroupProps {
  links: ReadonlyArray<SettingsLink>;
  header?: string;
  footer?: string;
}

export const SettingsLinkGroup = ({ links, header, footer }: SettingsLinkGroupProps) => {
  if (links.length === 0) return null;

  return (
    <>
      {header === undefined ? (
        <View className="h-8" />
      ) : (
        <SettingsGroupLabel>{header}</SettingsGroupLabel>
      )}
      <SettingsCard>
        {links.map(({ id, ...link }, index) => (
          <Fragment key={id}>
            {index > 0 ? <SettingsRowDivider /> : null}
            <SettingsRow {...link} />
          </Fragment>
        ))}
      </SettingsCard>
      {footer === undefined ? null : <SettingsFooter>{footer}</SettingsFooter>}
    </>
  );
};
