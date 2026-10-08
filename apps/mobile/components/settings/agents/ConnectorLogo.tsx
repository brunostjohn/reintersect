import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { isWebSearchToolkit } from "@reintersect/effect/schema";
import { Search } from "lucide-react-native";
import { View } from "react-native";
import { BrandLogo, INTEGRATION_BRANDS } from "@/components/brand/BrandLogo";
import { ToolkitLogo } from "@/components/brand/ToolkitLogo";
import { Icon } from "@/components/native/Icon";
import { providerFromParam } from "@/components/settings/integrations/integrationProviders";

const LOGO_SIZE = 24;
const GLYPH_SIZE = 14;

export interface ConnectorIdentity {
  slug: string;
  name: string;
}

export const connectorName = (toolkit: ConnectorIdentity) =>
  isWebSearchToolkit(toolkit) ? m.connections_web_search_name() : toolkit.name;

const Plate = ({ children }: { children: ReactNode }) => (
  <View
    className="items-center justify-center border border-black/10 bg-card dark:border-white/15"
    style={{
      borderCurve: "continuous",
      borderRadius: LOGO_SIZE / 4,
      height: LOGO_SIZE,
      width: LOGO_SIZE,
    }}
  >
    {children}
  </View>
);

export const ConnectorLogo = ({ toolkit }: { toolkit: ConnectorIdentity }) => {
  const provider = providerFromParam(toolkit.slug);

  if (isWebSearchToolkit(toolkit)) {
    return (
      <Plate>
        <Icon icon={Search} size={GLYPH_SIZE} tone="label" />
      </Plate>
    );
  }
  if (provider !== undefined) {
    return (
      <Plate>
        <BrandLogo name={INTEGRATION_BRANDS[provider]} size={GLYPH_SIZE} />
      </Plate>
    );
  }
  return <ToolkitLogo slug={toolkit.slug} size={LOGO_SIZE} />;
};
