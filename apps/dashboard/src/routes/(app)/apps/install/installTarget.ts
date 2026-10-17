import type { InstallTarget } from "./types";
import {
  AppDirectInstallRequestPayload,
  AppInstallIdPayload,
  AppPublishRequestPayload,
  ApproveAppInstallPayload,
} from "@reintersect/backend/client";
import { Option, pipe, Schema } from "effect";
import {
  DIRECT_INSTALL_PARAM,
  PUBLISH_PARAM,
  RECONSENT_PARAM,
} from "$lib/components/apps/reconsentLink";

const InstallLinkSchema = ApproveAppInstallPayload.pipe(Schema.omit("kind", "config"));

const DirectInstallSchema = AppDirectInstallRequestPayload.pipe(Schema.pick("appId"));

const paramOf = (params: URLSearchParams, name: string) => params.get(name) ?? undefined;

const installLinkOf = (params: URLSearchParams) =>
  Schema.decodeUnknownOption(InstallLinkSchema)({
    clientId: paramOf(params, "client_id"),
    redirectUri: paramOf(params, "redirect_uri"),
    codeChallenge: paramOf(params, "code_challenge"),
    codeChallengeMethod: paramOf(params, "code_challenge_method"),
    state: paramOf(params, "state"),
  });

const reconsentOf = (params: URLSearchParams) =>
  Schema.decodeUnknownOption(AppInstallIdPayload)({ installId: paramOf(params, RECONSENT_PARAM) });

const publishOf = (params: URLSearchParams) =>
  Schema.decodeUnknownOption(AppPublishRequestPayload)({
    requestId: paramOf(params, PUBLISH_PARAM),
  });

const directOf = (params: URLSearchParams) =>
  Schema.decodeUnknownOption(DirectInstallSchema)({ appId: paramOf(params, DIRECT_INSTALL_PARAM) });

export const installTargetOf = (params: URLSearchParams) =>
  pipe(
    installLinkOf(params),
    Option.map((link): InstallTarget => ({ _tag: "install", link })),
    Option.orElse(() =>
      Option.map(
        reconsentOf(params),
        ({ installId }): InstallTarget => ({
          _tag: "reconsent",
          installId,
        }),
      ),
    ),
    Option.orElse(() =>
      Option.map(
        publishOf(params),
        ({ requestId }): InstallTarget => ({ _tag: "publish", requestId }),
      ),
    ),
    Option.orElse(() =>
      Option.map(directOf(params), ({ appId }): InstallTarget => ({ _tag: "direct", appId })),
    ),
    Option.getOrElse((): InstallTarget => ({ _tag: "invalid" })),
  );

export const originOf = (url: string) =>
  Option.getOrUndefined(Option.liftThrowable(() => new URL(url).origin)());
