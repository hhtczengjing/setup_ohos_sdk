import * as os from 'os'
import * as path from 'path'

export type Platform =
  | 'windows-x64'
  | 'linux-x64'
  | 'linux-arm64'
  | 'linux-x86'
  | 'macos-x64'
  | 'macos-x86'
  | 'macos-arm64'

/**
 * Detect the current platform
 */
export function getPlatform(
  nodePlatform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): Platform {
  const platform = nodePlatform

  if (platform === 'win32') {
    if (arch === 'x64') {
      return 'windows-x64'
    }
    throw new Error(`Unsupported Windows architecture: ${arch}`)
  }

  if (platform === 'linux') {
    if (arch === 'x64') {
      return 'linux-x64'
    }
    if (arch === 'arm64') {
      return 'linux-arm64'
    }
    throw new Error(`Unsupported Linux architecture: ${arch}`)
  }

  if (platform === 'darwin') {
    if (arch === 'x64') {
      return 'macos-x64'
    }
    if (arch === 'arm64') {
      return 'macos-arm64'
    }
    throw new Error(`Unsupported macOS architecture: ${arch}`)
  }

  throw new Error(`Unsupported platform: ${platform}`)
}

/**
 * Get the base installation directory
 */
export function getInstallBaseDir(): string {
  return path.join(os.homedir(), 'ohos')
}

/**
 * Get the command-line tools directory
 */
export function getCommandLineToolsDir(version: string): string {
  return path.join(getInstallBaseDir(), version, 'command-line-tools')
}

/**
 * Get the HOS_SDK_HOME directory
 */
export function getHosSdkHome(version: string): string {
  return path.join(getCommandLineToolsDir(version), 'sdk')
}

/**
 * Get the HDC tools directory
 */
export function getHdcHome(version: string): string {
  return path.join(getHosSdkHome(version), 'default', 'openharmony', 'toolchains')
}

/**
 * Get the NODE_HOME directory (internal use)
 *
 * Windows packages contain node.exe directly in tool/node, while macOS and
 * Linux packages place the node binaries in tool/node/bin.
 */
export function getNodeHome(version: string): string {
  return path.join(getCommandLineToolsDir(version), 'tool', 'node')
}

/**
 * Get the directory that should be added to PATH for the bundled Node.js.
 */
export function getNodeBinDir(
  version: string,
  nodePlatform: NodeJS.Platform = process.platform
): string {
  const nodeHome = getNodeHome(version)
  return nodePlatform === 'win32' ? nodeHome : path.join(nodeHome, 'bin')
}

/**
 * Get the bundled Node.js executable path.
 */
export function getNodeExecutablePath(
  version: string,
  nodePlatform: NodeJS.Platform = process.platform
): string {
  return path.join(
    getNodeBinDir(version, nodePlatform),
    nodePlatform === 'win32' ? 'node.exe' : 'node'
  )
}
