import type { CSSProperties } from "react";
import {
  Body,
  Container,
  Font,
  Head,
  Heading,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";

interface EmailShellProps {
  children?: React.ReactNode;
  title?: string;
  preview: string;
}

export const EmailShell = ({ children, title, preview }: EmailShellProps) => (
  <Html>
    <Head>
      <Font
        fallbackFontFamily="Helvetica"
        fontFamily="Inter"
        fontStyle="normal"
        fontWeight={400}
        webFont={{
          url: "https://fonts.gstatic.com/s/inter/v18/UcCO3FwrK3iLTeHuS_nVMrMxCp50SjIw2boKoduKmMEVuLyfAZ9hiA.woff2",
          format: "woff2",
        }}
      />
      <Font
        fallbackFontFamily="Helvetica"
        fontFamily="Inter"
        fontStyle="normal"
        fontWeight={600}
        webFont={{
          url: "https://fonts.gstatic.com/s/inter/v18/UcC73FwrK3iLTeHuS_fjbvMwCp50PDca1ZL7.woff2",
          format: "woff2",
        }}
      />
      <Font
        fallbackFontFamily="Helvetica"
        fontFamily="Inter"
        fontStyle="normal"
        fontWeight={700}
        webFont={{
          url: "https://fonts.gstatic.com/s/inter/v18/UcC73FwrK3iLTeHuS_fjbvMwCp50BTca1ZL7.woff2",
          format: "woff2",
        }}
      />
      <style>{`
        h1, h2, h3, h4, h5, h6 { color: #ffffff !important; }
        /* Prevent Gmail from overriding background colors */
        .logo-container { background-color: #9068F7 !important; }
        .content-container { background-color: #1a1a1a !important; }
        .footer-container { background-color: #0c0c0c !important; }
        [data-ogsc] .logo-container { background-color: #9068F7 !important; }
        [data-ogsc] .content-container { background-color: #1a1a1a !important; }
        [data-ogsc] .footer-container { background-color: #0c0c0c !important; }
      `}</style>
    </Head>
    <Body style={main}>
      <Tailwind>
        <Preview>{preview}</Preview>
        <Container style={logoContainer} className="logo-container">
          <Img
            src="https://apollo.cdn.reintersect.com/logo.png"
            height={50}
            alt="Reintersect logo"
            style={{
              margin: "20px auto",
            }}
          />
          {title && <Heading style={heading}>{title}</Heading>}
        </Container>
        <Container style={{ backgroundColor: "#1a1a1a" }} className="content-container">
          {children}
        </Container>
        {/* footer */}
        <Container style={{ backgroundColor: "#0c0c0c" }} className="footer-container">
          <Section className="w-full p-4 text-center">
            <table className="w-full">
              <tr className="w-full">
                <td align="center">
                  <Link href="https://reintersect.com">
                    <Img
                      alt="Reintersect logo"
                      height="20"
                      className="p-0.5"
                      src="https://apollo.cdn.reintersect.com/logoTextOnly.png"
                    />
                  </Link>
                </td>
              </tr>
              {/* SOCIALS */}
              {/* <tr>
              <td align="center">
                <Row className="table-cell h-[44px] w-[56px] align-bottom">
                  <Column className="pr-[8px]">
                    <Link href="#">
                      <Img
                        alt="X"
                        height="36"
                        src="https://react.email/static/x-logo.png"
                        width="36"
                      />
                    </Link>
                  </Column>
                  <Column>
                    <Link href="#">
                      <Img
                        alt="Instagram"
                        height="36"
                        src="https://react.email/static/instagram-logo.png"
                        width="36"
                      />
                    </Link>
                  </Column>
                </Row>
              </td>
            </tr> */}
              <tr>
                <td align="center">
                  <Text className="my-[4px] max-w-[400px] text-[12px] leading-[16px] text-zinc-400">
                    Reintersect, Inc. 28 Geary St, STE 650, Suite #534, San Francisco, CA 94108,
                    United States
                  </Text>
                  {/* <Text className="mb-0 mt-[4px] text-[16px] leading-[24px] text-gray-400">
                  mail@example.com +123456789
                </Text> */}
                </td>
              </tr>
            </table>
          </Section>
        </Container>
      </Tailwind>
    </Body>
  </Html>
);

const logoContainer = {
  padding: "40px",
  backgroundColor: "#9068F7",
  width: "100%",
};

const main = {
  margin: "0 !important",
  // fontFamily:
  //   '"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif',
};

const heading = {
  fontSize: "24px",
  fontWeight: "600",
  color: "#ffffff",
  textAlign: "center" as CSSProperties["textAlign"],
};
