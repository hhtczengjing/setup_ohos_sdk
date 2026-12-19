import * as fs from 'fs'
import * as path from 'path'
import * as core from '@actions/core'
import * as tc from '@actions/tool-cache'
import * as exec from '@actions/exec'
import * as crypto from 'crypto'
import { Platform, getCommandLineToolsDir, getInstallBaseDir } from './utils'
import { getVersionManifestData } from './version'

/**
 * Platform info with URL and checksum
 */
interface PlatformDownloadInfo {
  url: string
  checksum?: string
  packageName?: string
}

/**
 * Remove query parameters (including signed URL credentials) before logging.
 */
function sanitizeUrl(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.search = ''
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return url.split('?')[0]
  }
}

/**
 * Remove a temporary file without failing the installation if cleanup fails.
 */
function removeFileQuietly(filePath: string): void {
  try {
    fs.rmSync(filePath, { force: true })
  } catch (error) {
    core.debug(
      `Failed to remove temporary file ${filePath}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

/**
 * Get a safe package filename for logs and format detection.
 */
export function getPackageFileName(url: string, packageName?: string): string {
  if (packageName) {
    return packageName
  }

  try {
    return path.basename(new URL(url).pathname) || 'sdk-package'
  } catch {
    return path.basename(url.split('?')[0]) || 'sdk-package'
  }
}

/**
 * Get the download URL and checksum for a specific version and platform from
 * the manifest, trying known legacy platform aliases.
 */
export async function getDownloadUrl(
  version: string,
  platform: Platform,
  owner: string,
  repo: string
): Promise<PlatformDownloadInfo> {
  const manifest = await getVersionManifestData(version, owner, repo)

  // Map internal platform names to manifest platform names. Some older
  // manifests used mac-x64/mac-arm64 instead of macos-x86/macos-arm64.
  const manifestPlatformNames = getManifestPlatformNames(platform)

  core.debug(
    `Platform mapping: internal '${platform}' -> manifest one of [${manifestPlatformNames.join(', ')}]`
  )
  core.debug(`Available platforms in manifest: ${Object.keys(manifest.platforms).join(', ')}`)

  const manifestPlatformName = manifestPlatformNames.find(
    name => manifest.platforms[name]
  )
  const platformInfo = manifestPlatformName
    ? manifest.platforms[manifestPlatformName]
    : undefined

  if (!platformInfo || !manifestPlatformName) {
    const availablePlatforms = Object.keys(manifest.platforms).join(', ')
    const harmonyOsOnly =
      Object.prototype.hasOwnProperty.call(manifest.platforms, 'harmonyos') &&
      Object.keys(manifest.platforms).length === 1
    const packageFormatHint = harmonyOsOnly
      ? '\nThis release only provides a unified "harmonyos" .tar.gz package, which is not supported by this action.'
      : ''

    throw new Error(
      `Platform '${platform}' (looked for '${manifestPlatformNames.join("', '")}') not found in version manifest for ${version}.\n` +
      `Available platforms: ${availablePlatforms}${packageFormatHint}`
    )
  }

  if (!platformInfo.downloadUrl) {
    throw new Error(
      `Platform '${manifestPlatformName}' in version ${version} does not contain a download URL`
    )
  }

  const packageName = getPackageFileName(platformInfo.downloadUrl, platformInfo.packageName)
  if (!packageName.toLowerCase().endsWith('.zip')) {
    throw new Error(
      `Unsupported package format for ${manifestPlatformName} in version ${version}: ${packageName}. ` +
        'Only .zip SDK packages are currently supported.'
    )
  }

  core.debug(`Matched manifest platform: ${manifestPlatformName}`)
  core.debug(`Download URL: ${sanitizeUrl(platformInfo.downloadUrl)}`)
  core.debug(`Checksum: ${platformInfo.sha256 || 'not provided'}`)

  return {
    url: platformInfo.downloadUrl,
    checksum: platformInfo.sha256,
    packageName
  }
}

/**
 * Map internal platform name to possible manifest platform names.
 */
function getManifestPlatformNames(platform: Platform): string[] {
  const platformMap: Record<Platform, string[]> = {
    'windows-x64': ['windows-x64'],
    'linux-x64': ['linux-x64'],
    'linux-arm64': ['linux-arm64'],
    'linux-x86': ['linux-x64', 'linux-x86'],
    'macos-x64': ['macos-x86', 'mac-x64', 'macos-x64'],
    'macos-x86': ['macos-x86', 'mac-x64', 'macos-x64'],
    'macos-arm64': ['macos-arm64', 'mac-arm64']
  }
  return platformMap[platform]
}

/**
 * Download result with path and checksum
 */
interface DownloadResult {
  path: string
  checksum?: string
}

/**
 * Download the SDK package
 */
export async function downloadPackage(
  version: string,
  platform: Platform,
  owner: string,
  repo: string,
  retries: number = 3
): Promise<DownloadResult> {
  const downloadInfo = await getDownloadUrl(version, platform, owner, repo)
  const packageName = getPackageFileName(downloadInfo.url, downloadInfo.packageName)

  core.info(`Downloading ${packageName}...`)
  core.debug(`Download URL: ${sanitizeUrl(downloadInfo.url)}`)

  let lastError: Error | undefined
  for (let attempt = 1; attempt <= retries; attempt++) {
    let downloadPath: string | undefined

    try {
      core.info(`Download attempt ${attempt}/${retries}`)
      core.debug(`Starting download from: ${sanitizeUrl(downloadInfo.url)}`)

      downloadPath = await tc.downloadTool(downloadInfo.url)

      core.info(`Downloaded to: ${downloadPath}`)
      const stats = fs.statSync(downloadPath)
      core.debug(`Downloaded file size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`)

      // Verify as part of the retry loop so a corrupted download is retried.
      await verifyPackageChecksum(downloadPath, downloadInfo.checksum)

      return {
        path: downloadPath,
        checksum: downloadInfo.checksum
      }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))
      core.warning(`Download attempt ${attempt} failed: ${lastError.message}`)

      if (downloadPath) {
        removeFileQuietly(downloadPath)
      }

      if (attempt < retries) {
        const waitTime = Math.min(2000 * 2 ** (attempt - 1), 30000)
        core.info(`Waiting ${waitTime}ms before retry (attempt ${attempt}/${retries})...`)
        await new Promise(resolve => setTimeout(resolve, waitTime))
      } else {
        core.error(`All ${retries} download attempts failed`)
      }
    }
  }

  throw new Error(
    `Failed to download and verify SDK for version ${version} after ${retries} attempts.\n` +
      `URL: ${sanitizeUrl(downloadInfo.url)}\n` +
      `Last error: ${lastError?.message}`
  )
}

/**
 * Verify the downloaded package checksum (SHA256)
 * If checksum is provided in manifest, validates the downloaded file
 * If checksum is not provided, logs a warning and continues
 */
export async function verifyPackageChecksum(
  downloadPath: string,
  expectedChecksum: string | undefined
): Promise<void> {
  if (!expectedChecksum) {
    core.warning('No checksum provided in manifest, skipping verification')
    return
  }

  core.info('Verifying package checksum...')

  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const stream = fs.createReadStream(downloadPath)

    stream.on('error', error => {
      reject(new Error(`Failed to read file for checksum verification: ${error.message}`))
    })

    stream.on('data', chunk => {
      hash.update(chunk)
    })

    stream.on('end', () => {
      const fileChecksum = hash.digest('hex')
      const expectedLower = expectedChecksum.toLowerCase()
      const fileLower = fileChecksum.toLowerCase()

      if (fileLower === expectedLower) {
        core.info(`Checksum verified: ${fileChecksum}`)
        resolve()
      } else {
        reject(
          new Error(
            `Checksum verification failed.\n` +
              `Expected: ${expectedLower}\n` +
              `Got:      ${fileLower}`
          )
        )
      }
    })
  })
}

/**
 * Extract the downloaded package directly to final location
 * Uses native unzip command to preserve symlinks
 */
export async function extractPackage(
  downloadPath: string,
  extractDir: string
): Promise<string> {
  core.info(`Extracting package to ${extractDir}...`)

  // Create extraction directory if it doesn't exist
  if (!fs.existsSync(extractDir)) {
    fs.mkdirSync(extractDir, { recursive: true })
  }

  try {
    // Use native unzip command to preserve symlinks on Linux/macOS
    if (process.platform !== 'win32') {
      core.info('Using native unzip command to preserve symlinks...')
      await exec.exec('unzip', ['-q', downloadPath, '-d', extractDir])
      const extractedPath = extractDir
      core.info(`Extracted to: ${extractedPath}`)
      return extractedPath
    } else {
      // On Windows, use tool-cache's extractZip
      core.info('Using tool-cache extractZip for Windows...')
      const extractedPath = await tc.extractZip(downloadPath, extractDir)
      core.info(`Extracted to: ${extractedPath}`)
      return extractedPath
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`Failed to extract package: ${message}`)
  }
}

export interface MissingSdkPath {
  relPath: string
  desc: string
}

/**
 * Return the required SDK paths that are missing or have the wrong type.
 */
export function getMissingSdkPaths(
  commandLineToolsDir: string,
  nodePlatform: NodeJS.Platform = process.platform
): MissingSdkPath[] {
  const requiredPaths: Array<MissingSdkPath & { kind: 'file' | 'directory' }> = [
    { relPath: 'bin', desc: 'bin directory', kind: 'directory' },
    {
      relPath: path.join('sdk', 'default', 'openharmony', 'toolchains'),
      desc: 'HDC toolchains directory',
      kind: 'directory'
    }
  ]

  if (nodePlatform === 'win32') {
    requiredPaths.push({
      relPath: path.join('tool', 'node', 'node.exe'),
      desc: 'Node.js executable',
      kind: 'file'
    })
  } else {
    requiredPaths.push({
      relPath: path.join('tool', 'node', 'bin'),
      desc: 'Node.js bin directory',
      kind: 'directory'
    })
  }

  const missing: MissingSdkPath[] = []

  for (const { relPath, desc, kind } of requiredPaths) {
    const fullPath = path.join(commandLineToolsDir, relPath)
    let valid = false

    try {
      const stat = fs.statSync(fullPath)
      valid = kind === 'file' ? stat.isFile() : stat.isDirectory()
    } catch {
      valid = false
    }

    if (!valid) {
      missing.push({ relPath, desc })
    }
  }

  return missing
}

/**
 * Verify the extracted SDK structure
 */
export async function verifySdkStructure(
  commandLineToolsDir: string,
  nodePlatform: NodeJS.Platform = process.platform
): Promise<void> {
  core.info('Verifying SDK structure...')

  const missingPaths = getMissingSdkPaths(commandLineToolsDir, nodePlatform)

  if (missingPaths.length > 0) {
    const missingDescriptions = missingPaths.map(({ relPath, desc }) => `${desc} (${relPath})`)
    throw new Error(
      `SDK structure verification failed. Missing or invalid paths:\n  - ${missingDescriptions.join('\n  - ')}`
    )
  }

  core.info('SDK structure verified successfully')
}

/**
 * Set executable permissions on Linux/macOS
 */
export async function setExecutablePermissions(commandLineToolsDir: string): Promise<void> {
  if (process.platform === 'win32') {
    return // Skip on Windows
  }

  core.info('Setting executable permissions...')

  try {
    // Make scripts in bin directory executable
    const binDir = path.join(commandLineToolsDir, 'bin')
    if (fs.existsSync(binDir)) {
      await exec.exec('chmod', ['-R', '+x', binDir])
    }

    // Make Node.js executable
    const nodeDir = path.join(commandLineToolsDir, 'tool', 'node', 'bin')
    if (fs.existsSync(nodeDir)) {
      await exec.exec('chmod', ['-R', '+x', nodeDir])
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    core.warning(`Failed to set executable permissions: ${message}`)
  }
}

/**
 * A directory looks like the command-line-tools root when it contains either
 * the bin directory or the sdk directory.
 */
function looksLikeSdkRoot(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, 'bin')) || fs.existsSync(path.join(dir, 'sdk'))
  )
}

/**
 * Normalize the three possible zip layouts:
 *   1. command-line-tools/... (standard)
 *   2. some-other-root/{bin,sdk,...}
 *   3. bin,sdk,... directly in the extraction directory
 */
export function normalizeExtractedLayout(extractDir: string, targetDir: string): void {
  if (looksLikeSdkRoot(targetDir)) {
    return
  }

  const candidates = fs
    .readdirSync(extractDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name !== '__MACOSX')
    .map(entry => path.join(extractDir, entry.name))
    .filter(dir => looksLikeSdkRoot(dir))

  if (candidates.length > 0) {
    const sourceDir = candidates[0]
    core.info(`Found SDK root in nested directory: ${path.basename(sourceDir)}`)
    fs.rmSync(targetDir, { recursive: true, force: true })
    fs.renameSync(sourceDir, targetDir)
    return
  }

  if (looksLikeSdkRoot(extractDir)) {
    core.info('SDK contents were extracted directly into the version directory')
    fs.mkdirSync(targetDir, { recursive: true })
    const targetName = path.basename(targetDir)

    for (const entry of fs.readdirSync(extractDir)) {
      if (entry === targetName) {
        continue
      }
      fs.renameSync(path.join(extractDir, entry), path.join(targetDir, entry))
    }
  }
}

/**
 * Install the SDK
 */
export async function installSdk(
  version: string,
  platform: Platform,
  owner: string,
  repo: string
): Promise<string> {
  const commandLineToolsDir = getCommandLineToolsDir(version)
  const installBaseDir = getInstallBaseDir()
  const finalDir = path.join(installBaseDir, version)

  core.info(`=== SDK Installation Started ===`)
  core.debug(`Detected platform: ${platform}`)
  core.debug(`Target SDK version: ${version}`)
  core.debug(`Installation base directory: ${installBaseDir}`)
  core.debug(`Target command-line-tools directory: ${commandLineToolsDir}`)

  // Reuse a complete installation, but remove partial leftovers so a failed
  // or interrupted previous run cannot be mistaken for a valid SDK.
  if (fs.existsSync(finalDir)) {
    if (getMissingSdkPaths(commandLineToolsDir).length === 0) {
      core.info(`SDK already installed at ${commandLineToolsDir}`)
      return commandLineToolsDir
    }

    core.warning('Existing SDK installation is incomplete, removing it before reinstalling')
    fs.rmSync(finalDir, { recursive: true, force: true })
  }

  // Download the package
  core.info(`Starting SDK download...`)
  const { path: downloadPath } = await downloadPackage(version, platform, owner, repo)

  try {
    // Ensure base directory exists
    if (!fs.existsSync(finalDir)) {
      fs.mkdirSync(finalDir, { recursive: true })
      core.debug(`Created directory: ${finalDir}`)
    }

    // Extract directly to final location. Native unzip preserves symlinks on
    // Linux/macOS; tool-cache handles Windows.
    core.info('Extracting SDK package...')
    const extractedPath = await extractPackage(downloadPath, finalDir)

    const extractedContents = fs.readdirSync(extractedPath)
    core.debug(`Extracted contents: ${extractedContents.join(', ')}`)
    core.debug(`Extracted path: ${extractedPath}`)
    core.debug(`Expected final path: ${commandLineToolsDir}`)

    normalizeExtractedLayout(finalDir, commandLineToolsDir)

    await verifySdkStructure(commandLineToolsDir)

    // Set executable permissions
    await setExecutablePermissions(commandLineToolsDir)

    core.info(`=== SDK Installation Completed Successfully ===`)
    core.info(`SDK installed at: ${commandLineToolsDir}`)
    return commandLineToolsDir
  } catch (error) {
    // Clean up on failure
    core.error(`SDK installation failed, cleaning up...`)
    fs.rmSync(finalDir, { recursive: true, force: true })
    throw error
  } finally {
    // The downloaded archive is only needed for this installation.
    removeFileQuietly(downloadPath)
  }
}
