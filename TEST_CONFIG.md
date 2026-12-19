# Test Configuration Guide

## Repository Integration Testing

The test suite includes integration tests that verify against the actual `ohos_command_line_tools` repository.

### Verified Repositories

#### Primary: hhtczengjing/ohos_command_line_tools
- **URL**: https://github.com/hhtczengjing/ohos_command_line_tools
- **Status**: ✅ Verified with correct manifest structure
- **Tested Versions**:
  - `6.1.0.830` - Includes all platforms: windows-x64, linux-x64, macos-x86, macos-arm64

#### Alternative: openharmony/ohos_command_line_tools
- **URL**: https://github.com/openharmony/ohos_command_line_tools
- **Status**: May use different manifest structure (verify before use)

### Platform Name Mapping

The manifest uses specific platform names that differ from internal naming:

| Internal Name | Manifest Name | Notes |
|---------------|---------------|-------|
| `windows-x64` | `windows-x64` | Direct mapping |
| `linux-x64` | `linux-x64` | Direct mapping |
| `linux-arm64` | `linux-arm64` | Direct mapping (when published) |
| `linux-x86` | `linux-x64` | Fallback to x64 |
| `macos-x64` | `macos-x86` | Maps to x86 variant |
| `macos-x86` | `macos-x86` | Direct mapping |
| `macos-arm64` | `macos-arm64` | Direct mapping |

### Running Integration Tests

```bash
# Run all tests including integration tests
npm test

# Run only integration tests
npm test -- integration.test.ts

# Run with verbose output
npm test -- --verbose

# Verify real manifest structure
curl -s https://raw.githubusercontent.com/hhtczengjing/ohos_command_line_tools/master/versions/6.1.0.830.json | jq '.platforms | keys'
```

### Environment Variables for Testing

Set these to override default test repository:

```bash
# Use different repository owner
export TEST_REPO_OWNER=openharmony

# Use different repository name
export TEST_REPO_NAME=ohos_command_line_tools

# Use specific version for testing
export TEST_VERSION=6.1.0.830
```

### Test Coverage

The test suite includes:

1. **Unit Tests**: Platform mapping, version comparison, checksum verification
2. **Installer Tests**: Download URL resolution with correct platform names
3. **Integration Tests**: Real manifest fetching from GitHub
4. **Mock Tests**: Error handling and fallback scenarios

### Notes

- Integration tests gracefully skip if network is unavailable
- Mock tests ensure unit functionality works independently
- All platform names must match the actual manifest structure
- Use `test-config.json` as reference for supported repositories and versions
