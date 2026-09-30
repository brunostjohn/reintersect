import type { EmailBrandAsset } from "#types";
import { Img } from "react-email";
import { emailBrandUrl } from "#assets";
import { useEmailShell } from "#context";
import { EMAIL_BRAND_ASSETS, EMAIL_BRAND_NAME } from "#theme";

const HIDDEN_UNTIL_DARK = { display: "none", maxHeight: 0, overflow: "hidden", msoHide: "all" };

interface BrandProps {
  readonly asset: EmailBrandAsset;
  readonly href?: string;
}

export const Brand = ({ asset, href }: BrandProps) => {
  const { assetOrigin } = useEmailShell();
  const { width, height } = EMAIL_BRAND_ASSETS[asset];

  const images = (
    <>
      <Img
        className="em-light-img"
        src={emailBrandUrl({ origin: assetOrigin, asset, scheme: "light" })}
        width={width}
        height={height}
        alt={EMAIL_BRAND_NAME}
      />
      <div className="em-dark-img" style={HIDDEN_UNTIL_DARK}>
        <Img
          src={emailBrandUrl({ origin: assetOrigin, asset, scheme: "dark" })}
          width={width}
          height={height}
          alt={EMAIL_BRAND_NAME}
        />
      </div>
    </>
  );

  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      data-skip-in-text
      style={{ display: "block", textDecoration: "none" }}
    >
      {images}
    </a>
  ) : (
    images
  );
};
