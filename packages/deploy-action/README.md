# Deploy to Reintersect

This GitHub Action checks and deploys a [Reintersect](https://reintersect.com) app. Each pull request
gets a preview and a comment with its playground link, and pushes to the default branch or a tag
deploy production.

It signs in with GitHub's OpenID Connect token, so your repository stores no Reintersect secret.

## Usage

First, trust the repository in Reintersect: **Settings → Developer → Apps → your app → Versions →
Deploy from GitHub**. Then add a workflow:

```yaml
name: Reintersect

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read
  id-token: write
  pull-requests: write

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with:
          node-version: 24
      - run: npm ci
      - uses: reintersect/deploy@v1
        with:
          app-id: ${{ vars.REINTERSECT_APP_ID }}
```

Apps created with `npm create reintersect@latest` already include this workflow.

## Inputs

| Input | Default | Use |
| --- | --- | --- |
| `app-id` | required | The app id from **Settings → Developer → Apps**. |
| `working-directory` | `.` | The folder that holds the app's `package.json`. |
| `preview` | `auto` | `auto` deploys production for pushes and manual runs on the default branch or a tag, and a preview otherwise. `true` always deploys a preview. `false` asks for production, which Reintersect accepts only from the branch or tag pinned on the repository's trust. |
| `base-url` | `https://api.reintersect.com` | The Reintersect API origin. |
| `comment` | `true` | Comment the preview's playground link on pull requests. |
| `github-token` | `${{ github.token }}` | Token for that comment. It needs `pull-requests: write`. |

## Outputs

| Output | Use |
| --- | --- |
| `version-id` | The id of the deployed version. |
| `playground-url` | The playground link for the deployed version. Empty when there isn't one. |

Pull requests from forks get a notice and no deploy, because GitHub gives forks no OIDC token.

## Docs

The full guide is at [developers.reintersect.com/ci](https://developers.reintersect.com/ci).

We publish this repository from Reintersect's monorepo on each release, so we can't merge pull
requests here. Please open an issue instead.
