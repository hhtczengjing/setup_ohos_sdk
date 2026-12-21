# Test Configuration Guide

This document describes the test fixtures, platform-name resolution, and environment variables used by the Jest suite.

## Real Manifest Integration Test

The integration test reads metadata from the actual `ohos_command_line_tools` repository. It does **not** download or install the SDK package.

### Default Repository

- **Owner/repository:** [`hhtczengjing/ohos_command_line_tools`](https://github.com/hhtczengjing/ohos_command_line_tools)
- **Default fixture version:** `6.1.0.830`
- **Verified platform keys for that fixture:** `windows-x64`, `linux-x64`, `macos-x86`, `macos-arm64`
- The test also verifies that the legacy `mac-x64` and `mac-arm64` keys are absent from that manifest.

For a successfully fetched manifest, the test asserts:

- `buildVersion` matches the requested version.
- `platforms` is non-empty.
- Every platform entry has an HTTPS `downloadUrl`.
- The expected `6.1.0.830` platform keys are present.

If the manifest cannot be fetched because the network or repository is unavailable, the test logs the reason and returns without failing the suite. The test allows up to 180 seconds for the raw-URL and GitHub API retry chain to finish, so an offline run may wait before skipping. If the manifest is fetched but its structure does not satisfy the assertions, the test fails.

### Alternative Repository

[`openharmony/ohos_command_line_tools`](https://github.com/openharmony/ohos_command_line_tools) can be selected with the environment variables below, but its manifest structure has not been verified by this project. The `buildVersion === requested version` assertion still applies.

## Platform Name Resolution

Internal platform names are resolved against the manifest in the order shown below. The first name present in `manifest.platforms` is used.

| Internal platform | Manifest names in resolution order | Automatically detected? |
|-------------------|------------------------------------|-------------------------|
| `windows-x64` | `windows-x64` | Yes, on Windows x64 |
| `linux-x64` | `linux-x64` | Yes, on Linux x64 |
| `linux-arm64` | `linux-arm64` | Yes, on Linux ARM64 |
| `linux-x86` | `linux-x64`, then `linux-x86` | No; retained as a compatibility/test alias |
| `macos-x64` | `macos-x86`, then `mac-x64`, then `macos-x64` | Yes, on macOS Intel |
| `macos-x86` | `macos-x86`, then `mac-x64`, then `macos-x64` | No; retained as a compatibility/test alias |
| `macos-arm64` | `macos-arm64`, then `mac-arm64` | Yes, on macOS Apple Silicon |

The fallback handles older manifests that used `mac-x64`, `macos-x64`, or `mac-arm64`. It is not a general compatibility claim across SDK versions: the selected entry must also contain a supported `.zip` download URL.

## Running Tests

Node.js 24 is used for development and CI.

```bash
# Install dependencies without lifecycle scripts, matching CI
npm ci --ignore-scripts

# Build, lint, and run all tests
npm run build
npm run lint
npm run test:ci

# Run the full suite with verbose output
npm test -- --runInBand --verbose

# Run only the integration test file
npm test -- integration.test.ts --runInBand
```

Jest maps `@actions/tool-cache`, `@actions/cache`, and `@actions/exec` to local mocks. Most tests therefore do not download SDK archives, modify the real user home directory, or populate the Actions cache.

## Integration Test Environment Variables

These variables affect the real manifest test:

| Variable | Default | Purpose |
|----------|---------|---------|
| `TEST_REPO_OWNER` | `hhtczengjing` | Manifest repository owner |
| `TEST_REPO_NAME` | `ohos_command_line_tools` | Manifest repository name |
| `TEST_VERSION` | `6.1.0.830` | Version whose manifest is fetched |

Examples:

```bash
# Test another repository owner
TEST_REPO_OWNER=openharmony npm test -- integration.test.ts --runInBand

# Test a different manifest version
TEST_VERSION=6.1.0.830 npm test -- integration.test.ts --runInBand
```

`test-config.json` is a human-readable snapshot of the default repositories and mapping. It is **not loaded by the tests**; use the environment variables above to override the integration-test target.

To inspect a manifest directly:

```bash
curl -fsSL \
  https://raw.githubusercontent.com/hhtczengjing/ohos_command_line_tools/master/versions/6.1.0.830.json \
  | jq '.buildVersion, (.platforms | keys)'
```

## Test Coverage

The suite currently covers:

- **Version utilities:** four-component version validation and version comparison.
- **Platform/path utilities:** OS/architecture detection, installation paths, and platform-specific Node.js paths.
- **Manifest fetching:** raw GitHub retrieval, in-memory caching, GitHub contents API fallback, and invalid manifest rejection.
- **Installer behavior:** download metadata/platform resolution, SHA-256 verification, and package filename handling.
- **Extraction layout:** standard nested roots, arbitrarily named SDK roots, and archives whose files are extracted directly into the version directory.
- **SDK validation:** required `bin` and toolchains directories plus Windows/POSIX Node.js layouts.
- **Cache behavior:** deterministic keys, restore before destination creation, cache misses, and non-fatal restore/save failures.
- **Environment/output configuration:** `HOS_SDK_HOME`, `DEVECO_SDK_HOME`, `HDC_HOME`, `NODE_HOME`, and platform-specific `PATH` entries.
- **Real manifest structure:** metadata compatibility with the default SDK repository.

When changing platform mappings, update both `src/installer.ts` and the table in this document, then adjust `test-config.json` and the fixture assertions if the default manifest changes.
