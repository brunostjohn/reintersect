/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { cloudfrontPublicKeyBase64Encoded } = await import("../secrets");

const { base64decode } = await import("nodejs-base64");

const cdnSigningKeyPair = new aws.cloudfront.PublicKey("AphroditeCdnSigningKeyPair", {
  comment: "CDN signing key pair for signed URLs",
  encodedKey: cloudfrontPublicKeyBase64Encoded.value.apply((v) => base64decode(v)),
});

const keypairId = new sst.Secret("CLOUDFRONT_KEYPAIR_ID", cdnSigningKeyPair.id);

const cdnKeyGroup = new aws.cloudfront.KeyGroup("AphroditeCdnKeyGroup", {
  comment: "CDN key group for signed URLs",
  items: [cdnSigningKeyPair.id],
});

export { keypairId, cdnKeyGroup };
