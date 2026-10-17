import type { InstallLinkProblem, NotInstallableReason } from "./types";
import { m } from "@reintersect/copy/messages";

export const INVALID_LINK_LINES = {
  incomplete: m.apps_install_invalid_incomplete,
  "unknown-client": m.apps_install_invalid_unknown_client,
  "redirect-uri-mismatch": m.apps_install_invalid_redirect_uri_mismatch,
  "unsupported-challenge-method": m.apps_install_invalid_challenge,
  "invalid-challenge": m.apps_install_invalid_challenge,
} satisfies Record<InstallLinkProblem, () => string>;

export const NOT_INSTALLABLE_LINES = {
  private: m.apps_install_not_installable_private,
  unpublished: m.apps_install_not_installable_unpublished,
  suspended: m.apps_install_not_installable_suspended,
  "dev-unavailable": m.apps_install_not_installable_dev_unavailable,
  "link-only": m.apps_install_not_installable_link_only,
} satisfies Record<NotInstallableReason, () => string>;
