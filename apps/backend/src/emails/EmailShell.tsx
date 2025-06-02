import {
  Html,
  Head,
  Font,
  Body,
  Preview,
  Container,
  Img,
  Heading,
  Tailwind,
  Section,
  Text,
  Link,
} from "@react-email/components";
import * as React from "react";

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
    </Head>
    <Body style={main}>
      <Tailwind>
        <Preview>{preview}</Preview>
        <Container style={logoContainer}>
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
        <Container style={{ backgroundColor: "#1a1a1a" }}>{children}</Container>
        {/* footer */}
        <Container style={{ backgroundColor: "#0c0c0c" }}>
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
                    Reintersect Limited, Dogpatch Labs, The CHQ Building, Custom House Quay, Dublin
                    1, D01 Y6H7, Ireland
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
  backgroundColor: "#0c0c0c",
  margin: "0 !important",
  // fontFamily:
  //   '"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif',
};

const heading = {
  fontSize: "24px",
  fontWeight: "600",
  color: "#ffffff",
  textAlign: "center",
};
