import type { EmailSpacing, EmailWorkspace } from "#types";
import { Img } from "react-email";
import { emailWorkspaceTileUrl } from "#assets";
import { useEmailShell } from "#context";
import { EMAIL_LIGHT, EMAIL_TONE_CLASS, typeStyle } from "#theme";
import { Block } from "./Block";

const WORKSPACE_SIZES = {
  title: { logo: 28, radius: 7, gap: 12, step: "title", tone: "ink" },
  meta: { logo: 20, radius: 5, gap: 8, step: "meta", tone: "muted" },
} as const;

interface WorkspaceProps extends EmailWorkspace {
  readonly size?: keyof typeof WORKSPACE_SIZES;
  readonly spacing?: EmailSpacing;
}

export const Workspace = ({
  name,
  seed,
  logoUrl,
  size = "title",
  spacing = "block",
}: WorkspaceProps) => {
  const { assetOrigin, scale } = useEmailShell();
  const { logo, radius, gap, step, tone } = WORKSPACE_SIZES[size];

  return (
    <Block spacing={spacing}>
      <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
        <tbody>
          <tr>
            <td style={{ verticalAlign: "middle" }}>
              <Img
                src={logoUrl ?? emailWorkspaceTileUrl({ origin: assetOrigin, seed, name })}
                width={logo}
                height={logo}
                alt=""
                style={{ borderRadius: `${radius}px`, objectFit: "cover" }}
              />
            </td>
            <td
              className={EMAIL_TONE_CLASS[tone]}
              style={{
                ...typeStyle(scale[step]),
                color: EMAIL_LIGHT[tone],
                paddingLeft: `${gap}px`,
                verticalAlign: "middle",
              }}
            >
              {name}
            </td>
          </tr>
        </tbody>
      </table>
    </Block>
  );
};
