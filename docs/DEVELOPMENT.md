# Development and Distribution

This guide describes the current build, test, packaging, and release workflow for `setup_ohos_sdk`.

## Current Architecture

| Item | Current value |
|------|---------------|
| Action reference | `hhtczengjing/setup_ohos_sdk@v1` (underscore in the repository name) |
| Implementation | TypeScript under `src/` |
| Intermediate output | `dist/` from `tsc`; ignored by git |
| Bundled output | `dist-ncc/`; checked in because GitHub Actions runs it directly |
| Action entry | `dist-ncc/index.js` in `action.yml` |
| JavaScript runtime | `node24` |
| Package manager | npm with `package-lock.json` |

The npm package name `setup-ohos-sdk` may contain hyphens, but it is not the GitHub repository name. All `uses:` references and repository URLs must use `hhtczengjing/setup_ohos_sdk`.

## Prerequisites

- Node.js 24 (matching CI and the action runtime)
- npm
- Git

No global `@vercel/ncc` installation is needed; it is a development dependency.

## Local Development

```bash
# Install dependencies without running lifecycle scripts (same as CI)
npm ci --ignore-scripts

# Compile TypeScript to dist/
npm run build

# Run ESLint
npm run lint

# Run Jest serially
npm run test:ci
```

For a faster feedback loop while working on tests:

```bash
npm test -- --runInBand --watch
```

The real-manifest integration test and its `TEST_*` overrides are documented in [../TEST_CONFIG.md](../TEST_CONFIG.md).

## Build the Action Bundle

```bash
# TypeScript compile + ncc bundle
npm run prepare
```

Or run the two steps separately:

```bash
npm run build
npm run package
```

The packaging command is:

```bash
ncc build dist/main.js -o dist-ncc
```

Commit **all generated files under `dist-ncc/`**, including any runtime chunks, when source behavior or bundled dependencies change. Do not edit generated bundle files manually. `dist/`, `lib/`, `node_modules/`, and coverage output are ignored.

CI has a `verify-dist` job that rebuilds the bundle and fails if `git status --porcelain -- dist-ncc` is non-empty. If that job fails, regenerate the bundle with Node.js 24 and the committed lockfile:

```bash
npm ci --ignore-scripts
npm run build
npm run package
```

Then review and commit the resulting `dist-ncc/` changes.

## CI Workflow

`.github/workflows/test.yml` contains:

1. **`unit-tests`**: build, lint, and Jest on Ubuntu, macOS, and Windows.
2. **`verify-dist`**: rebuild with ncc and ensure the checked-in bundle is current.
3. **`test-action`**: run `uses: ./` with the latest version on Ubuntu, macOS, and Windows and print environment variables and outputs.
4. **`test-specific-version`**: install version `6.1.0.830` and verify the command-line-tools directory.
5. **`test-outputs`**: verify all three action outputs are non-empty.

The action integration jobs install real SDK packages (or restore them from cache) and therefore are separate from the metadata-only Jest integration test.

## Change Checklist

Before opening a pull request:

1. Update source, tests, `action.yml`, and documentation as needed.
2. Run `npm run lint` and `npm run test:ci`.
3. Run `npm run package` after source or dependency changes.
4. Commit the updated `dist-ncc/` output.
5. If inputs, outputs, environment variables, platforms, or caching behavior changed, update [../README.md](../README.md).
6. If platform aliases or test fixtures changed, update [../TEST_CONFIG.md](../TEST_CONFIG.md) and `../test-config.json`.

For dependency changes, update `package.json` and `package-lock.json` together, then rebuild and commit `dist-ncc/`.

## Release Checklist

1. Confirm CI is green on the commit to release.
2. Confirm `action.yml` still points to `dist-ncc/index.js` and uses the intended runtime.
3. Confirm the public repository and documentation use the underscore reference `hhtczengjing/setup_ohos_sdk`.
4. Create and push the semantic version tag used by the project, such as `v1.0.1`.
5. Update the movable major tag (`v1`) according to the project's release process, or publish the corresponding major-version ref for consumers.
6. Verify the released ref can be resolved from a separate workflow and that `uses: hhtczengjing/setup_ohos_sdk@v1` starts successfully.

Consumers that require immutable builds can pin a full commit SHA instead of the movable `v1` tag.

## Historical ncc Notes

The following documents preserve the earlier ncc evaluation and migration process. They are archival material, not current instructions:

- [DISTRIBUTION_METHODS.md](./DISTRIBUTION_METHODS.md)
- [NCC_EXPLANATION.md](./NCC_EXPLANATION.md)
- [NCC_QUICK_GUIDE.md](./NCC_QUICK_GUIDE.md)

For current contribution instructions, use this page and [../README.md](../README.md).
