import {
  PREVIEW_GATEWAY_PORT,
  PREVIEW_HOST_HEADER,
  PREVIEW_PORT_HEADER,
  PREVIEW_PROTOCOL_HEADER,
  PREVIEW_SECRET_HEADER,
} from "@reintersect/effect/previewUrls";
import { COMMAND_RUNTIME_DIR } from "./codingCommandRunner";

export const PREVIEW_CADDY_VERSION = "2.11.4";
export const PREVIEW_CADDY_SHA256 =
  "527fbf917c39189a1e3b31d34fa955601680b2d5c8055d2a87b8b9588dec7bb9";
export const PREVIEW_CADDY_PATH = `${COMMAND_RUNTIME_DIR}/caddy-${PREVIEW_CADDY_VERSION}`;
export const PREVIEW_CADDY_CONFIG_PATH = `${COMMAND_RUNTIME_DIR}/preview.Caddyfile`;

const proxyHeaders = `
      header_up Host {vars.preview_host}
      header_up X-Forwarded-Host {vars.preview_host}
      header_up X-Forwarded-Proto {vars.preview_scheme}
      header_up -X-Reintersect-Preview-*`;

export const PREVIEW_CADDY_CONFIGURATION = `{
  admin off
  persist_config off
  auto_https off
  log default {
    exclude http.log.error
  }
}
:${PREVIEW_GATEWAY_PORT} {
  @authorized {
    header ${PREVIEW_SECRET_HEADER} {$REINTERSECT_PREVIEW_SECRET}
    header_regexp previewPort ${PREVIEW_PORT_HEADER} ^(102[4-9]|10[3-9][0-9]|1[1-9][0-9]{2}|[2-9][0-9]{3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5])$
    header_regexp previewHost ${PREVIEW_HOST_HEADER} ^[a-z0-9][a-z0-9.-]+(:[0-9]{1,5})?$
    header_regexp previewScheme X-Forwarded-Proto ^https?$
    not header_regexp previewReserved ${PREVIEW_PORT_HEADER} ^(2019|2375|2376|${PREVIEW_GATEWAY_PORT})$
  }
  handle @authorized {
    vars preview_port {http.request.header.${PREVIEW_PORT_HEADER}}
    vars preview_host {http.request.header.${PREVIEW_HOST_HEADER}}
    vars preview_scheme {http.request.header.X-Forwarded-Proto}
    @http header ${PREVIEW_PROTOCOL_HEADER} http
    handle @http {
      reverse_proxy 127.0.0.1:{vars.preview_port} {${proxyHeaders}
      }
    }
    @https header ${PREVIEW_PROTOCOL_HEADER} https
    handle @https {
      reverse_proxy 127.0.0.1:{vars.preview_port} {${proxyHeaders}
        transport http {
          tls
          tls_insecure_skip_verify
        }
      }
    }
    respond 403
  }
  respond 403
}
`;
