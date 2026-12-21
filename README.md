# Setup HarmonyOS Next SDK

A GitHub Action that installs the HarmonyOS Next command-line tools, configures the environment for Hvigor/DevEco-compatible builds, and caches the installation between workflow runs.

## Features

- ✅ Install a specific SDK version or automatically use the version in `VERSION`
- ✅ Windows x64, Linux x64/ARM64, macOS Intel, and macOS Apple Silicon support
- ✅ Exact-version caching through the GitHub Actions cache
- ✅ SHA-256 verification when the manifest provides a checksum
- ✅ Automatic retries for package downloads
- ✅ `HOS_SDK_HOME`, `DEVECO_SDK_HOME`, `HDC_HOME`, `NODE_HOME`, and `PATH` configuration
- ✅ Installation integrity checks and normalization of common archive layouts

> **Important:** the GitHub repository and Action reference use an underscore: `hhtczengjing/setup_ohos_sdk@v1`. Do not write `hhtczengjing/setup-ohos-sdk@v1`; that hyphenated repository name does not exist.

## Usage

### Basic Usage (Latest Version)

```yaml
name: Build with HarmonyOS Next SDK
on: [push, pull_request]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7

      - name: Setup HarmonyOS Next SDK
        uses: hhtczengjing/setup_ohos_sdk@v1

      - name: Build
        run: |
          echo "SDK Version: ${{ env.COMMANDLINE_TOOLS_VERSION }}"
          echo "SDK Home: ${{ env.HOS_SDK_HOME }}"
```

### Specify a Version

```yaml
- name: Setup HarmonyOS Next SDK
  uses: hhtczengjing/setup_ohos_sdk@v1
  with:
    version: '6.1.0.830'
```

Versions must contain four numeric components, for example `6.1.0.830`. When `version` is omitted, the action reads the latest version from the SDK repository's `VERSION` file. If an explicitly requested version cannot be resolved, the action fails rather than silently falling back to another version.

### Use Outputs

```yaml
- name: Setup HarmonyOS Next SDK
  id: setup-sdk
  uses: hhtczengjing/setup_ohos_sdk@v1

- name: Verify Installation
  run: |
    echo "Command-line tools: ${{ steps.setup-sdk.outputs.command-line-tools-path }}"
    echo "SDK Home: ${{ steps.setup-sdk.outputs.sdk-home }}"
    echo "HDC Home: ${{ steps.setup-sdk.outputs.hdc-home }}"
```

## Inputs

| Input | Description | Required | Default |
|-------|-------------|----------|---------|
| `version` | HarmonyOS Next SDK version, such as `6.1.0.830`. Leave empty to use the latest version from `VERSION`. | No | `''` |
| `github-token` | Token used for authenticated GitHub API fallback requests when fetching `VERSION` or version manifests. It is not exported to later workflow steps. | No | `${{ github.token }}` |

## Outputs

| Output | Description |
|--------|-------------|
| `command-line-tools-path` | Full path to the `command-line-tools` directory |
| `sdk-home` | Full path to the SDK directory (`HOS_SDK_HOME` / `DEVECO_SDK_HOME`) |
| `hdc-home` | Full path to the HDC toolchain directory |

## Environment Variables

The action exports the following variables for subsequent steps:

| Variable | Value / Purpose |
|----------|-----------------|
| `COMMANDLINE_TOOLS_VERSION` | Installed SDK version |
| `COMMANDLINE_TOOL_DIR` | Full path to `command-line-tools` |
| `HOS_SDK_HOME` | `<COMMANDLINE_TOOL_DIR>/sdk` |
| `DEVECO_SDK_HOME` | Same as `HOS_SDK_HOME`; used by Hvigor and DevEco tooling |
| `HDC_HOME` | `<HOS_SDK_HOME>/default/openharmony/toolchains` |
| `NODE_HOME` | `<COMMANDLINE_TOOL_DIR>/tool/node` |
| `PATH` | Prepends `command-line-tools/bin`, `HDC_HOME`, and the bundled Node.js binary directory |

On Windows, `node.exe` is located directly under `NODE_HOME`. On Linux and macOS, the bundled Node.js binaries are under `NODE_HOME/bin`.

## Supported Platforms

| Runner | Internal platform | Notes |
|--------|-------------------|-------|
| Windows x64 | `windows-x64` | |
| Linux x64 | `linux-x64` | |
| Linux ARM64 | `linux-arm64` | Requires the selected version to publish `linux-arm64` |
| macOS Intel x64 | `macos-x64` | Supports current and legacy manifest platform names |
| macOS Apple Silicon | `macos-arm64` | Also accepts the legacy `mac-arm64` manifest name |

Linux x86 and macOS x86 aliases also exist in the platform-mapping code for compatibility and tests; they are not automatically detected on current runners. The exact manifest names and fallback order are documented in [TEST_CONFIG.md](./TEST_CONFIG.md#platform-name-resolution).

## How It Works

1. Detects the runner OS and architecture.
2. Resolves the requested version and fetches `versions/{version}.json`. Metadata is read from `raw.githubusercontent.com` on `master` or `main`, with the GitHub contents API as a fallback.
3. Reuses a complete existing installation, or removes an incomplete version directory before continuing.
4. Attempts to restore the version directory from the GitHub Actions cache. A restored but incomplete directory is discarded and reinstalled.
5. Downloads the platform `.zip` package when needed, retrying failed downloads and checksum mismatches up to three attempts by default.
6. Verifies the package SHA-256 when `sha256` is present in the manifest. Manifests without a checksum produce a warning and continue.
7. Extracts the archive, normalizes supported root layouts, and verifies the required directories and Node.js executable.
8. Sets executable permissions on Linux/macOS, exports environment variables, prepends `PATH`, and sets action outputs.

The structure check requires:

- `bin/`
- `sdk/default/openharmony/toolchains/`
- `tool/node/node.exe` on Windows, or `tool/node/bin/` on Linux/macOS

## Installation Layout

The default installation base is the runner user's home directory:

```text
$HOME/ohos/
└── <version>/
    └── command-line-tools/
        ├── bin/
        ├── sdk/
        │   └── default/openharmony/toolchains/
        └── tool/node/
```

On Windows, `$HOME` corresponds to `%USERPROFILE%`.

## Caching

- **Cache key:** `ohos-sdk-{version}-{platform}`
- **Cached path:** `$HOME/ohos/{version}` (the whole version directory, not only `command-line-tools`)
- **Save timing:** After a fresh installation; an existing installation or successful cache hit is not saved again
- **Failure handling:** Cache restore/save errors produce warnings and do not fail a successful installation

The key is exact and includes the internal platform name. No `restore-keys` prefix fallback is configured, so a different version or platform does not restore another key. GitHub cache scope, retention, and eviction rules still apply; see [GitHub's cache documentation](https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/caching-dependencies-to-speed-up-workflows).

## Runner Requirements

GitHub-hosted runners include the required extraction tools. For self-hosted runners, ensure:

- The runner supports `node24` JavaScript actions.
- `unzip` is available on Linux and macOS (used to preserve symlinks).
- The runner can reach GitHub metadata endpoints and the package download URL.
- The Actions cache is available if you want caching; cache failures are non-fatal.

Only `.zip` packages listed in the version manifest are supported. Releases that publish only a unified `harmonyos` `.tar.gz` package are not supported.

## SDK Source

The action currently reads manifests from [hhtczengjing/ohos_command_line_tools](https://github.com/hhtczengjing/ohos_command_line_tools):

- Latest version: `VERSION`
- Version metadata: `versions/{version}.json`
- Package format: platform-specific `.zip` archives
- Available versions: [`versions/`](https://github.com/hhtczengjing/ohos_command_line_tools/tree/master/versions)

## Examples

### Matrix Build (Multi-Platform)

```yaml
name: Multi-Platform Build
on: [push]

jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest, macos-latest, windows-latest]
    runs-on: ${{ matrix.os }}

    steps:
      - uses: actions/checkout@v7

      - name: Setup HarmonyOS Next SDK
        uses: hhtczengjing/setup_ohos_sdk@v1
        with:
          version: '6.1.0.830'

      - name: Build App
        run: |
          echo "Building on ${{ runner.os }}"
          # Your build commands here
```

### Version Matrix

```yaml
name: Version Matrix Build
on: [push]

jobs:
  build:
    strategy:
      matrix:
        sdk-version: ['6.1.0.830', '6.1.1.460']
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v7

      - name: Setup HarmonyOS Next SDK v${{ matrix.sdk-version }}
        uses: hhtczengjing/setup_ohos_sdk@v1
        with:
          version: ${{ matrix.sdk-version }}

      - name: Build with ${{ matrix.sdk-version }}
        run: echo "Building with SDK ${{ env.COMMANDLINE_TOOLS_VERSION }}"
```

Replace the example versions with versions published in the SDK repository.

## Troubleshooting

### `Unable to resolve action ... repository not found`

Check the `uses:` spelling. The correct reference is:

```yaml
uses: hhtczengjing/setup_ohos_sdk@v1
```

The repository name uses an underscore between `setup` and `ohos`: `setup_ohos_sdk`. The hyphenated form `setup-ohos-sdk` is only the npm package name, not the GitHub Action repository. Also verify that the requested ref (`v1`, a release tag, branch, or commit SHA) exists and that the workflow can access the repository.

### Invalid version format

The version must match `X.X.X.X` with numeric components. Use the exact directory/file prefix from [`versions/`](https://github.com/hhtczengjing/ohos_command_line_tools/tree/master/versions).

### Version or manifest could not be resolved

Check that:

- The requested version has a `versions/{version}.json` manifest.
- The runner can access `raw.githubusercontent.com` and `api.github.com`.
- The GitHub token has permission to read the repository if the API fallback is used.

An explicitly requested version is not replaced by the latest version when its manifest is missing.

### Platform not found / unsupported package format

The selected manifest must contain an entry for the runner platform. The error lists all available platform names. If the only entry is `harmonyos`, that release provides a unified `.tar.gz` package and cannot be installed by this action.

### Download or checksum verification failed

Downloads are retried three times, including checksum failures. If the final error is a checksum mismatch, the downloaded archive does not match the manifest's `sha256`; verify that the manifest and release asset are correct. Network errors and unavailable download URLs are reported with the sanitized URL (query strings and signatures removed).

### SDK structure verification failed

The archive was extracted but does not contain the expected directories or Node.js files. The error lists each missing path. Possible causes are an unsupported archive layout, a corrupted package, or an incompatible SDK release. Remove the affected version from `$HOME/ohos` and retry; if the run restored a bad cached copy, also remove the corresponding Actions cache entry.

### `unzip: command not found`

On Linux or macOS, install `unzip` on the self-hosted runner. GitHub-hosted runners already include it.

### Cache is not restored

Cache entries are exact-key matches and are subject to branch scope, retention, and storage limits. A cache miss is normal for a new version, platform, or branch that cannot access the base-branch cache. The action still installs the SDK directly.

For additional diagnostics, re-run the workflow with [step debug logging](https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/troubleshooting-workflows/enabling-debug-logging) enabled.

## Development

The action is written in TypeScript and runs from the checked-in ncc bundle at `dist-ncc/index.js`. Development requires Node.js 24.

```bash
# Install dependencies without running lifecycle scripts (matches CI)
npm ci --ignore-scripts

# Compile TypeScript to dist/
npm run build

# Lint and test
npm run lint
npm run test:ci

# Regenerate the checked-in action bundle
npm run package
```

`npm run prepare` runs both `build` and `package`. After changing source files, commit the resulting changes under `dist-ncc/`; `dist/`, `lib/`, and `node_modules/` are ignored. CI verifies that `dist-ncc/` is up to date.

The test suite includes unit tests and metadata-only integration tests against the real SDK manifest repository. It does not download or install the full SDK during Jest tests. See [TEST_CONFIG.md](./TEST_CONFIG.md) for test repository overrides and platform-resolution details.

Additional implementation and distribution notes are available in [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md).

## License

[MIT](./LICENSE)

## Contributing

Contributions are welcome. Please run lint, tests, and `npm run package` before opening a pull request, and include the regenerated `dist-ncc/` output when source behavior changes.
