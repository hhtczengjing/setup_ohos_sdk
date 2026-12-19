import * as core from '@actions/core'

/**
 * Platform information in the version manifest
 */
export interface PlatformInfo {
  downloadUrl: string
  packageName: string
  sha256?: string
}

/**
 * Version manifest structure
 */
export interface VersionManifest {
  buildVersion: string
  platforms: {
    [key: string]: PlatformInfo
  }
}

const FETCH_TIMEOUT_MS = 20000
const RAW_BRANCHES = ['master', 'main']
const manifestCache = new Map<string, VersionManifest>()

interface FetchTextResult {
  ok: boolean
  status: number
  text: string
}

/**
 * Fetch a small text/JSON resource with a timeout that also covers reading
 * the response body.
 */
async function fetchText(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = FETCH_TIMEOUT_MS
): Promise<FetchTextResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const text = await response.text()
    return { ok: response.ok, status: response.status, text }
  } finally {
    clearTimeout(timer)
  }
}

async function fetchTextWithRetry(
  url: string,
  init: RequestInit = {},
  attempts: number = 2
): Promise<FetchTextResult> {
  let lastError: Error | undefined

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const result = await fetchText(url, init)

      // Retry transient server errors, but not 404s or permission errors.
      if (result.status >= 500 && attempt < attempts) {
        throw new Error(`HTTP ${result.status}`)
      }

      return result
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))

      if (attempt < attempts) {
        await new Promise(resolve => setTimeout(resolve, 500 * attempt))
      }
    }
  }

  throw lastError ?? new Error('Request failed')
}

function getGitHubApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'setup-ohos-sdk',
    'X-GitHub-Api-Version': '2022-11-28'
  }

  const token = process.env.GITHUB_TOKEN
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  return headers
}

/**
 * Try to read a file from raw.githubusercontent.com on the common default
 * branch names. Returns undefined when every raw attempt fails.
 */
async function fetchRawFile(
  owner: string,
  repo: string,
  filePath: string
): Promise<string | undefined> {
  for (const branch of RAW_BRANCHES) {
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`

    try {
      core.debug(`Attempting to fetch ${filePath} from: ${rawUrl}`)
      const response = await fetchTextWithRetry(rawUrl)

      if (response.ok) {
        return response.text
      }

      if (response.status !== 404) {
        core.debug(`Raw request failed with HTTP ${response.status}; trying next source`)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      core.debug(`Failed to fetch from raw URL: ${message}. Trying next source...`)
    }
  }

  return undefined
}

/**
 * Read a file through the GitHub contents API.
 */
async function fetchFileFromGitHubApi(
  owner: string,
  repo: string,
  filePath: string
): Promise<string> {
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/')
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}`

  const response = await fetchTextWithRetry(url, {
    headers: getGitHubApiHeaders()
  })

  if (!response.ok) {
    throw new Error(
      `GitHub API request failed with HTTP ${response.status}: ${response.text.slice(0, 200)}`
    )
  }

  let data: unknown
  try {
    data = JSON.parse(response.text)
  } catch {
    throw new Error('GitHub API returned invalid JSON')
  }

  if (Array.isArray(data)) {
    throw new Error(`Expected a file, got directory`)
  }

  const file = data as { type?: string; content?: string }
  if (file.type !== 'file') {
    throw new Error(`Expected a file, got ${file.type ?? 'unknown response'}`)
  }

  if (!file.content) {
    throw new Error('GitHub API response did not include file content')
  }

  return Buffer.from(file.content, 'base64').toString('utf-8')
}

function parseManifest(text: string, version: string): VersionManifest {
  let manifest: VersionManifest

  try {
    manifest = JSON.parse(text) as VersionManifest
  } catch {
    throw new Error(`Version ${version} manifest is not valid JSON`)
  }

  if (
    !manifest ||
    typeof manifest !== 'object' ||
    !manifest.platforms ||
    typeof manifest.platforms !== 'object' ||
    Array.isArray(manifest.platforms)
  ) {
    throw new Error(`Version ${version} manifest is missing a valid "platforms" object`)
  }

  return manifest
}

function getManifestCacheKey(owner: string, repo: string, version: string): string {
  return `${owner}/${repo}/${version}`
}

/**
 * Clear the in-memory manifest cache (primarily useful for tests).
 */
export function clearManifestCache(): void {
  manifestCache.clear()
}

/**
 * Get version manifest from ohos_command_line_tools repository.
 * Tries raw URLs first, then falls back to the GitHub API.
 */
export async function getVersionManifest(
  version: string,
  owner: string,
  repo: string
): Promise<VersionManifest> {
  const cacheKey = getManifestCacheKey(owner, repo, version)
  const cached = manifestCache.get(cacheKey)
  if (cached) {
    core.debug(`Using in-memory manifest for ${version}`)
    return cached
  }

  const rawText = await fetchRawFile(owner, repo, `versions/${version}.json`)

  if (rawText !== undefined) {
    try {
      const manifest = parseManifest(rawText, version)
      manifestCache.set(cacheKey, manifest)
      core.info(`Fetched manifest for version ${version} from raw GitHub URL`)
      core.debug(
        `Manifest platforms available: ${Object.keys(manifest.platforms).join(', ')}`
      )
      return manifest
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      core.debug(`Raw manifest was invalid: ${message}. Trying GitHub API...`)
    }
  }

  try {
    const content = await fetchFileFromGitHubApi(owner, repo, `versions/${version}.json`)
    const manifest = parseManifest(content, version)
    manifestCache.set(cacheKey, manifest)
    core.info(`Fetched manifest for version ${version} from GitHub API`)
    core.debug(
      `Manifest platforms available: ${Object.keys(manifest.platforms).join(', ')}`
    )
    return manifest
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Failed to fetch version manifest for ${version}: ${error.message}`)
    }
    throw error
  }
}

/**
 * Get latest version number from VERSION file.
 * Tries direct URLs first, then falls back to the GitHub API.
 */
export async function getLatestVersionNumber(
  owner: string,
  repo: string
): Promise<string> {
  const rawText = await fetchRawFile(owner, repo, 'VERSION')

  if (rawText !== undefined) {
    const version = rawText.trim()
    if (version) {
      core.info(`Latest version from VERSION file: ${version}`)
      return version
    }
    core.debug('VERSION file was empty; trying GitHub API')
  }

  try {
    const version = (await fetchFileFromGitHubApi(owner, repo, 'VERSION')).trim()
    if (!version) {
      throw new Error('VERSION file is empty')
    }

    core.info(`Latest version from VERSION file (via API): ${version}`)
    return version
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Failed to fetch latest version: ${error.message}`)
    }
    throw error
  }
}

/**
 * Resolve version manifest.
 * If inputVersion is provided, tries to fetch that version's manifest.
 * If not provided or not found, fetches the latest version's manifest.
 */
export async function resolveVersionManifest(
  inputVersion: string | undefined,
  owner: string,
  repo: string
): Promise<VersionManifest> {
  let version = inputVersion?.trim()

  if (!version) {
    core.info('No version specified, fetching latest version...')
    version = await getLatestVersionNumber(owner, repo)
  }

  core.info(`Resolving manifest for version: ${version}`)

  try {
    return await getVersionManifest(version, owner, repo)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)

    if (inputVersion?.trim()) {
      throw new Error(
        `Failed to resolve version ${inputVersion}: ${message}\n` +
          `Available versions can be found at: https://github.com/${owner}/${repo}/tree/master/versions`
      )
    }

    throw new Error(
      `Failed to fetch latest version manifest: ${message}\n` +
        `Please check your network connection or specify a version explicitly.`
    )
  }
}
