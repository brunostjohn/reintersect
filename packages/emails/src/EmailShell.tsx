import type { EmailShellProps } from "#types";
import { Head, Html, Preview } from "react-email";
import { Brand, Divider, Masthead, Why } from "#components";
import { EmailShellContext } from "#context";
import { EMAIL_STYLE_SHEETS, emailFontSheet } from "#styles";
import {
  EMAIL_COLUMN_WIDTH,
  EMAIL_FONT_STACK,
  EMAIL_HOME_URL,
  EMAIL_LIGHT,
  EMAIL_SCALE,
} from "#theme";
import { MsoColumnClose, MsoColumnOpen } from "./mso";

const SignOff = () => (
  <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
    <tbody>
      <tr>
        <td style={{ paddingTop: `${EMAIL_SCALE.spacing.block}px` }}>
          <Brand asset="wordtext" href={EMAIL_HOME_URL} />
        </td>
      </tr>
    </tbody>
  </table>
);

export const EmailShell = ({
  assetOrigin,
  preview,
  why,
  manage,
  sender,
  children,
}: EmailShellProps) => {
  const { gutter } = EMAIL_SCALE;

  return (
    <EmailShellContext value={{ assetOrigin, sender }}>
      <Html lang="en" dir="ltr">
        <Head>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="color-scheme" content="light dark" />
          <meta name="supported-color-schemes" content="light dark" />
          <meta
            name="format-detection"
            content="telephone=no, date=no, address=no, email=no, url=no"
          />
          <style>{emailFontSheet(assetOrigin)}</style>
          {EMAIL_STYLE_SHEETS.map((sheet) => (
            <style key={sheet}>{sheet}</style>
          ))}
        </Head>
        <body
          className="em-bg"
          style={{ backgroundColor: EMAIL_LIGHT.background, margin: 0, padding: 0 }}
        >
          <Preview>{preview}</Preview>
          <table
            role="presentation"
            width="100%"
            cellPadding={0}
            cellSpacing={0}
            border={0}
            className="em-bg"
            style={{ backgroundColor: EMAIL_LIGHT.background }}
          >
            <tbody>
              <tr>
                <td
                  align="left"
                  className="em-gutter em-bg em-ink"
                  style={{
                    padding: `${gutter.top}px ${gutter.side}px ${gutter.bottom}px`,
                    backgroundColor: EMAIL_LIGHT.background,
                    color: EMAIL_LIGHT.ink,
                    fontFamily: EMAIL_FONT_STACK,
                  }}
                >
                  <MsoColumnOpen />
                  <table
                    role="presentation"
                    width="100%"
                    cellPadding={0}
                    cellSpacing={0}
                    border={0}
                    style={{ width: "100%", maxWidth: `${EMAIL_COLUMN_WIDTH}px` }}
                  >
                    <tbody>
                      <tr>
                        <td>
                          <Masthead />
                          {children}
                          <Divider />
                          <Why why={why} manage={manage} />
                          <SignOff />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <MsoColumnClose />
                </td>
              </tr>
            </tbody>
          </table>
        </body>
      </Html>
    </EmailShellContext>
  );
};
