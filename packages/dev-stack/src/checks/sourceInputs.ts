export const SOURCE_TEST_INPUTS: Readonly<
  Record<string, { readonly sourceHash: string; readonly inputs: readonly string[] }>
> = {
  "apps/backend/scripts/snapshot/manifest.test.ts": {
    sourceHash: "8fa9e1de5038ad7821fade056ee7791e6243786ff93aa2cd5b4b6cdb879ee22f",
    inputs: ["apps/backend/scripts/snapshot/", "packages/database/prisma/"],
  },
  "apps/backend/src/api.client-safe.test.ts": {
    sourceHash: "220bf110fa512d689f816df7ca8b948ca7170ca1bc8316625a7ef386a68f9b1e",
    inputs: ["apps/backend/src/"],
  },
  "apps/backend/src/mutations/server/team.slugUniqueness.test.ts": {
    sourceHash: "496474a27d1a452ee98b05558a80cbb8d91faa27fac72c4a092f6c60cffd6bd3",
    inputs: ["packages/database/prisma/migrations/"],
  },
  "apps/backend/src/workspaceAccess/migrationBackfill.test.ts": {
    sourceHash: "3aa312b8b681beb77b708b898dff0ce4708eca87715b546c9ab381042c41cf9d",
    inputs: ["packages/database/prisma/migrations/"],
  },
  "apps/background-jobs/src/ai/harness/harnessSandboxFiles.test.ts": {
    sourceHash: "2d8efe7a7bdf68470a697a8ce10cedefc488e3591d086297e9018ebb44aa4ffd",
    inputs: [],
  },
  "apps/background-jobs/src/ai/harness/harnessStream.fixtures.test.ts": {
    sourceHash: "4991d64e44f69784c08b68cee6f377c1ed4d80c58a5b7812698cd9774f65420a",
    inputs: ["apps/background-jobs/src/ai/harness/__fixtures__/"],
  },
  "apps/background-jobs/src/ai/tools/coding/searchHandlers.test.ts": {
    sourceHash: "341a708df5ddd558a3f30526a25a1846ed298b1acb7ca96124fb1c926e299400",
    inputs: ["sandbox/runtime/"],
  },
  "apps/background-jobs/src/evals/links/context/run.test.ts": {
    sourceHash: "083f37a1c43c946f98275c6c673bcd3b973abd568022628b4faa1de7d674d5ae",
    inputs: ["apps/background-jobs/src/evals/links/fixtures/"],
  },
  "apps/background-jobs/src/evals/links/runs/costCap.test.ts": {
    sourceHash: "e2f82a7292166760294ee7deb3eae536c39df4c570e5dc2a5f3e1954a4362063",
    inputs: ["apps/background-jobs/src/evals/links/fixtures/"],
  },
  "apps/background-jobs/src/evals/memory/bench/run.test.ts": {
    sourceHash: "cdde3c1d12feee6113cc1b2691f2706ed864dabb8d4dd34b21e47b3bddb26f04",
    inputs: [],
  },
  "apps/background-jobs/src/evals/memory/extraction/fixtureBundles.test.ts": {
    sourceHash: "ee99b06c86fa3c342268e9598fce09196508c3473d851cba366d08f5dc6465d8",
    inputs: ["apps/background-jobs/src/evals/memory/fixtures/extraction/"],
  },
  "apps/background-jobs/src/evals/structuring/assign/run.test.ts": {
    sourceHash: "341ae352290cfccec9f473eb3ee4e890823b01c140a71de6cba54bae04ead73d",
    inputs: [],
  },
  "apps/background-jobs/src/evals/structuring/frontier/settled.test.ts": {
    sourceHash: "1389483a3b73a7ace3fc31d942283559e69db2f8399092e10a593ea61e2376c3",
    inputs: [],
  },
  "apps/background-jobs/src/evals/structuring/frontier/status.test.ts": {
    sourceHash: "22e30ae014f00f49d8e5b78e1c47433752537f20d8597996ebf4c6e55e5a9ef6",
    inputs: [],
  },
  "apps/background-jobs/src/exports/boundary.test.ts": {
    sourceHash: "9dbb3e066cabdf1e8dd7926ff27903d1aa53c943c33305c4c280c0e14ea6cfcb",
    inputs: ["apps/background-jobs/src/"],
  },
  "apps/background-jobs/src/referenceContext/pipeline.test.ts": {
    sourceHash: "32efab2ca3fb85b9f5e6b353df1de6593baec7f17ba572117e009cce6b341f55",
    inputs: ["packages/effect/src/schema/referenceLines/fixtures/"],
  },
  "apps/background-jobs/src/referenceContext/projection.test.ts": {
    sourceHash: "3136d11221c93df08ea1a5e868835b9952f3c01940ffeb994f7026be7120c2e2",
    inputs: ["packages/effect/src/schema/referenceLines/fixtures/"],
  },
  "apps/background-jobs/src/services/codingBrowserProxy.test.ts": {
    sourceHash: "1669144930e00a3f257e9cbf0022bc1306d19033a9bc3980be8d0b0905a805de",
    inputs: ["sandbox/runtime/"],
  },
  "apps/background-jobs/src/services/codingCommandRunner.test.ts": {
    sourceHash: "b7c7e9c05b1ed6dfef0d1d4888a1bbf02a03e82af81099d26bb6d7fc59150cd7",
    inputs: ["sandbox/runtime/"],
  },
  "apps/background-jobs/src/services/codingPreviewGatewayRuntime.test.ts": {
    sourceHash: "289c413898a294a715df0229b3e486ba3296371c401cd0d0ea13a97ca5401a82",
    inputs: ["sandbox/runtime/"],
  },
  "apps/background-jobs/src/services/codingPreviewWarmRuntime.test.ts": {
    sourceHash: "71019e5be223ab5d22c77d4c35d01cd9b6c6259700f7dbb87532c610711edd18",
    inputs: ["sandbox/runtime/"],
  },
  "apps/background-jobs/src/services/codingReviewProgramRuntime.test.ts": {
    sourceHash: "f5e221c140b789829895ef39d5eb712bb0e8b4956ffb5d96e5904de54e684b0c",
    inputs: ["sandbox/runtime/"],
  },
  "apps/background-jobs/src/services/codingWorkspaceAttachmentCredentials.test.ts": {
    sourceHash: "d8bc8030f93627c8befb4f4f5fad7a4b2ddf381ad388cb6db91da97a9b9c6e9f",
    inputs: ["sandbox/runtime/"],
  },
  "apps/background-jobs/src/services/codingWorkspaceFiles.test.ts": {
    sourceHash: "6c2508d0df60eb5a7a5c81b799c615a1c144b1330983ff1f473e9b821b4f5c7e",
    inputs: [],
  },
  "apps/background-jobs/src/services/codingWorkspaceProvisioning.test.ts": {
    sourceHash: "7313e6f24414ff9e5e54c7a5224a8fde6342f06cae1edd81d63961f940be6994",
    inputs: [],
  },
  "apps/dashboard/src/hooks.server.test.ts": {
    sourceHash: "52b8364528e07c81f213bcd4a8da87002e4a5e20dd722319391e62456e4cc9ca",
    inputs: ["apps/dashboard/src/app.html"],
  },
  "apps/dashboard/src/lib/components/agents/motion/easing.test.ts": {
    sourceHash: "dbf2117c2179bf87c43010ce652405acdf7df6abc6af96e5f66d572c1801c26f",
    inputs: ["config/tailwind-config/"],
  },
  "apps/dashboard/src/lib/constants.test.ts": {
    sourceHash: "3abd48e0d75cd1292b3f126f256b09054576ab6c8832b0140592db708a2b59d8",
    inputs: ["apps/dashboard/src/app.html"],
  },
  "apps/dashboard/src/lib/search/questionGate.svelte.test.ts": {
    sourceHash: "bf1ca7d095385d4b909728c5ab5b8e58236ba538ad15c93dce4d3a268f97fec3",
    inputs: ["apps/dashboard/src/lib/search/questionGate.svelte.ts", "packages/effect/src/"],
  },
  "apps/landing/src/lib/components/homepage/dither/standin.test.ts": {
    sourceHash: "e9e2a885be5d3410c760e6b7581ec2d838c8ef239e800d4c575eeef045583e63",
    inputs: ["apps/landing/src/lib/components/homepage/dither.css"],
  },
  "apps/landing/src/lib/components/homepage/footer-wordmark/geometry.test.ts": {
    sourceHash: "f789b47c96dc29f61215a8ecb4ba331c25b59246efe2c1a427e9235735450034",
    inputs: [
      "apps/landing/src/lib/components/LogoWithText.svelte",
      "apps/landing/src/lib/components/homepage/footer.css",
    ],
  },
  "apps/landing/src/lib/components/homepage/product/ProductCitation.svelte.test.ts": {
    sourceHash: "56e7cc49462f2c372d9ad2e62692e08b1d07a36c739b688c88c83f9cf3b1da18",
    inputs: ["apps/landing/src/lib/components/homepage/product/citation.css"],
  },
  "apps/landing/src/lib/components/homepage/testimonial/reveal.test.ts": {
    sourceHash: "c800b96520c5a1cf23db2441752cae17e3d18c07026fca07293a1b128c4e46dc",
    inputs: ["apps/landing/src/lib/components/homepage/testimonial/testimonial.css"],
  },
  "apps/shared/src/csp.test.ts": {
    sourceHash: "840518f414eadda6854ea443272ac79ad807c17435c57336a59f6b178050e60a",
    inputs: ["apps/shared/src/app.html"],
  },
  "packages/chat-structuring/src/browserSafety.test.ts": {
    sourceHash: "d5265453471bdeabfd445c7407cc36dbf28c46fef4e39049d7f7884ad92902cb",
    inputs: ["packages/chat-structuring/src/"],
  },
  "packages/chat-structuring/src/contract/jsonSchema.test.ts": {
    sourceHash: "8cf467c54242939fa0a346d52e4793b235dd1e4379c8e3cecfdc2408401df8f3",
    inputs: ["packages/chat-structuring/schemas/contract.schema.json"],
  },
  "packages/copy/src/vite.test.ts": {
    sourceHash: "f7e09f6bf069b5b64ff44a457c6f6cc188e5e553850eae71e460b1e5e54f7237",
    inputs: ["packages/copy/"],
  },
  "packages/database/src/agentFixtures/connectorParts.test.ts": {
    sourceHash: "363c97f40c140d6eb80b9b8635e40d56bb7b6fe2638ea715acf86f22b5040bbe",
    inputs: ["packages/database/prisma/migrations/"],
  },
  "packages/database/src/dbObjects/dbObjects.test.ts": {
    sourceHash: "d4e0afd4d0dbf0723035b0085f618ece87edfc862b32178fbb92bb07cbbc8401",
    inputs: ["packages/database/prisma/", "packages/database/src/dbObjects/"],
  },
  "packages/database/src/dbObjects/memberActorProfile.test.ts": {
    sourceHash: "7438f32abb305b4a8ab22ea97810eaa51ee6ba8b29add988cef525cf8869bff6",
    inputs: ["packages/database/prisma/migrations/"],
  },
  "packages/dev-stack/src/checks/selection.test.ts": {
    sourceHash: "8c14d870b05ab0adda7d03fcd244503d93f7bb7e7a623c50a5b1fd3d41fdca76",
    inputs: [],
  },
  "packages/dev-stack/src/checks/sourceInputs.test.ts": {
    sourceHash: "43861b33e47255cf5d227c30da0ac735cd6ce85822e57b28b0cfcc378be10971",
    inputs: [],
  },
  "packages/dev-stack/src/e2e-build.test.ts": {
    sourceHash: "775315707125fb035160ae97a825f5c5b8a2dac9db02cc63e35d0d4b2fa7db12",
    inputs: [],
  },
  "packages/dev-stack/src/ports.test.ts": {
    sourceHash: "11da0144a42f228c0a0d21efd3d8e50c229d2450a1d29f52c1f0511e48a4ccb0",
    inputs: [],
  },
  "packages/dev-stack/src/registry-profile-compatibility.test.ts": {
    sourceHash: "097ecbb20d807b86e53ba8a0c18fbeb81156267e8fd219a4303824d831a84370",
    inputs: [],
  },
  "packages/dev-stack/src/registry.test.ts": {
    sourceHash: "7e755cca3d17cbf1c953e62c8ba7a08103344043f49a1a73545c40be60a600e3",
    inputs: ["packages/dev-stack/src/registry-process-fixture.ts"],
  },
  "packages/effect/src/ai/harness/bootstrap.test.ts": {
    sourceHash: "6db4ae7d021fc97ca96183dd2699ca7bade051dfee1b8af5484fb09accc07536",
    inputs: ["sandbox/harness/"],
  },
  "packages/effect/src/ai/harness/claudeCodeBridge.test.ts": {
    sourceHash: "cd890b720243eba0870a3468aba8f560e2f327d68dc26ad0a6ad0365a5907030",
    inputs: [],
  },
  "packages/effect/src/ai/harness/codexBridge.test.ts": {
    sourceHash: "d0b4fe001adb107a322c932f49887703fb872dba727bf8ebad85ef42691f78ec",
    inputs: [],
  },
  "packages/effect/src/schema/referenceLines/stateLine.test.ts": {
    sourceHash: "de478da5bcaf747fb391351c2b3741d856eaa27f72821931506f630056bad684",
    inputs: ["packages/effect/src/schema/referenceLines/fixtures/"],
  },
  "packages/effect/src/services/s3/service.test.ts": {
    sourceHash: "432e4967bdf6d69fdd88a63f353f2b767ab50ebf4893bbc58e0c36c1d53a2ae7",
    inputs: [],
  },
  "packages/effect/src/services/vercelSandbox/fileListing.test.ts": {
    sourceHash: "1c6fbf3a9ef61b3fbe0b1cb88b8c5d9eda3a390976b3d84d38920bb44822afb0",
    inputs: ["sandbox/runtime/"],
  },
  "packages/effect/src/services/vercelSandbox/sandbox.test.ts": {
    sourceHash: "34a96c5b276711b71472c418446db0088f73b5b41b26a0553a8fd4ff0fec9600",
    inputs: [],
  },
  "packages/tiptap-svelte/src/svelte/nodes/agentBlock/AgentBlockNode.svelte.test.ts": {
    sourceHash: "6196ba61e43170824cb4b742150df43ea69b26ac4a32a8c27c719040d0dec465",
    inputs: ["packages/tiptap-svelte/src/svelte/staticRenderer/tiptap.css"],
  },
  "packages/tiptap-svelte/src/svelte/staticRenderer/interactiveNodeRenderers.test.ts": {
    sourceHash: "082d46798e5d4c79766f16f6b33b4c6494b06863af435678b95aa47e86e38bd5",
    inputs: ["packages/tiptap-svelte/src/svelte/staticRenderer/tiptap.css"],
  },
  "packages/ui/src/lib/components/ui/file-preview/lazyImports.test.ts": {
    sourceHash: "0336ce35f56fe3b7d4508bafda6d357df65201735fa239a2a1004249643ed2d9",
    inputs: ["packages/ui/src/lib/components/ui/file-preview/"],
  },
  "packages/ui/src/lib/components/ui/file-preview/loaders/docx.test.ts": {
    sourceHash: "4c22d82833478380fc89ad72b7056e45ea6c9c5a94157c9f243c562bff673f2f",
    inputs: ["packages/ui/src/lib/components/ui/file-preview/fixtures/"],
  },
  "packages/ui/src/lib/components/ui/file-preview/loaders/font.test.ts": {
    sourceHash: "1169c8f4fca1ed4b85ad0eb1ee8e9d8f16093491d6708b0a79ba2c9c4071f45a",
    inputs: ["packages/ui/src/lib/components/ui/file-preview/fixtures/"],
  },
  "packages/ui/src/lib/components/ui/file-preview/loaders/odt.test.ts": {
    sourceHash: "dfc00625401d6d5ab2022d288f0711399758360566a1ba970425cb3f17c396b5",
    inputs: ["packages/ui/src/lib/components/ui/file-preview/fixtures/"],
  },
  "packages/ui/src/lib/components/ui/file-preview/loaders/presentation.test.ts": {
    sourceHash: "b67996e6a2b550ec3840097cb8ca9ad5bb24c68643e0cbe76497f17a2ae1ab64",
    inputs: ["packages/ui/src/lib/components/ui/file-preview/fixtures/"],
  },
  "packages/ui/src/lib/components/ui/file-preview/loaders/spreadsheet.test.ts": {
    sourceHash: "d93c3c1a450c5986ecaa0a2eeebea8a07996e532666434fbfcfc392c84d0558e",
    inputs: ["packages/ui/src/lib/components/ui/file-preview/fixtures/"],
  },
  "packages/zero/src/__test__/notificationCompatibilityMigration.test.ts": {
    sourceHash: "61cb999c4e8264841e3d95ff3a314dabd4ee0f67a70d5b7738c39514134d7508",
    inputs: ["packages/database/prisma/migrations/"],
  },
};
