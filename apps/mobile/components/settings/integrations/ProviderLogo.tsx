import type { IntegrationProviderValue } from "@reintersect/effect/schema";
import { BrandLogo, INTEGRATION_BRANDS } from "@/components/brand/BrandLogo";

export interface ProviderLogoProps {
  provider: IntegrationProviderValue;
  size?: number;
}

export const ProviderLogo = ({ provider, size = 24 }: ProviderLogoProps) => (
  <BrandLogo name={INTEGRATION_BRANDS[provider]} size={size} />
);
