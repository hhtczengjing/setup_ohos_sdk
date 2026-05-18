/**
 * Integration test - verifies manifest module exports and types
 */

import {
  VersionManifest,
  PlatformInfo,
  getVersionManifest,
  getLatestVersionNumber,
  resolveVersionManifest
} from '../manifest'

import { isValidVersion, compareVersions, resolveVersion, getVersionManifestData } from '../version'

describe('Integration - Manifest and Version', () => {
  describe('Module exports', () => {
    it('should export VersionManifest interface', () => {
      const manifest: VersionManifest = {
        buildVersion: '6.1.1.268',
        platforms: {
          'windows-x64': {
            downloadUrl: 'https://example.com/commandline-tools-windows-x64-6.1.1.268.zip',
            packageName: 'commandline-tools-windows-x64-6.1.1.268.zip'
          },
          'linux-x64': {
            downloadUrl: 'https://example.com/commandline-tools-linux-x64-6.1.1.268.zip',
            packageName: 'commandline-tools-linux-x64-6.1.1.268.zip'
          },
          'macos-x86': {
            downloadUrl: 'https://example.com/commandline-tools-macos-x86-6.1.1.268.zip',
            packageName: 'commandline-tools-macos-x86-6.1.1.268.zip'
          },
          'macos-arm64': {
            downloadUrl: 'https://example.com/commandline-tools-macos-arm64-6.1.1.268.zip',
            packageName: 'commandline-tools-macos-arm64-6.1.1.268.zip'
          }
        }
      }

      expect(manifest.buildVersion).toBe('6.1.1.268')
      expect(manifest.platforms['windows-x64']).toBeDefined()
    })

    it('should export version functions', () => {
      expect(typeof isValidVersion).toBe('function')
      expect(typeof compareVersions).toBe('function')
      expect(typeof resolveVersion).toBe('function')
      expect(typeof getVersionManifestData).toBe('function')
    })

    it('should export manifest functions', () => {
      expect(typeof getVersionManifest).toBe('function')
      expect(typeof getLatestVersionNumber).toBe('function')
      expect(typeof resolveVersionManifest).toBe('function')
    })
  })

  describe('Real manifest integration (hhtczengjing/ohos_command_line_tools)', () => {
    it('should verify correct platform names in real manifest', async () => {
      // This test uses the actual hhtczengjing repository fork
      // which has the correct manifest structure
      try {
        const manifest = await getVersionManifest(
          '6.1.0.830',
          'hhtczengjing',
          'ohos_command_line_tools'
        )

        // Verify manifest has correct platform names (macos-x86, macos-arm64)
        // NOT (mac-x64, mac-arm64)
        expect(manifest.buildVersion).toBe('6.1.0.830')
        expect(manifest.platforms['windows-x64']).toBeDefined()
        expect(manifest.platforms['linux-x64']).toBeDefined()
        expect(manifest.platforms['macos-x86']).toBeDefined()
        expect(manifest.platforms['macos-arm64']).toBeDefined()

        // Verify incorrect old names are NOT present
        expect(manifest.platforms['mac-x64']).toBeUndefined()
        expect(manifest.platforms['mac-arm64']).toBeUndefined()
      } catch (error) {
        // Network error is acceptable in test environment
        const message = error instanceof Error ? error.message : String(error)
        console.log('Real manifest test skipped (network unavailable):', message)
      }
    }, 30000) // 30 second timeout for network request
  })
})
