import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import * as cache from '@actions/cache'
import * as core from '@actions/core'
import {
  getCacheKey,
  restoreSdkFromCache,
  saveSdkToCache
} from '../cache'

jest.mock('@actions/core', () => ({
  info: jest.fn(),
  warning: jest.fn(),
  debug: jest.fn(),
  error: jest.fn()
}))

const restoreCacheMock = cache.restoreCache as jest.MockedFunction<typeof cache.restoreCache>
const saveCacheMock = cache.saveCache as jest.MockedFunction<typeof cache.saveCache>

describe('Cache', () => {
  let tempRoot: string

  beforeEach(() => {
    jest.clearAllMocks()
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ohos-cache-test-'))
  })

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true })
  })

  it('builds a deterministic key for version and platform', () => {
    expect(getCacheKey('6.1.0.830', 'windows-x64')).toBe(
      'ohos-sdk-6.1.0.830-windows-x64'
    )
  })

  it('restores cache even when the destination directory does not exist yet', async () => {
    const missingPath = path.join(tempRoot, '6.1.0.830')
    restoreCacheMock.mockResolvedValue('ohos-sdk-6.1.0.830-linux-x64')

    await expect(
      restoreSdkFromCache('6.1.0.830', 'linux-x64', missingPath)
    ).resolves.toBe(true)

    expect(restoreCacheMock).toHaveBeenCalledWith(
      [missingPath],
      'ohos-sdk-6.1.0.830-linux-x64'
    )
  })

  it('returns false on a cache miss', async () => {
    const missingPath = path.join(tempRoot, '6.1.0.830')
    restoreCacheMock.mockResolvedValue(undefined)

    await expect(
      restoreSdkFromCache('6.1.0.830', 'macos-arm64', missingPath)
    ).resolves.toBe(false)
  })

  it('does not fail the action when restore throws', async () => {
    const missingPath = path.join(tempRoot, '6.1.0.830')
    restoreCacheMock.mockRejectedValue(new Error('cache service unavailable'))

    await expect(
      restoreSdkFromCache('6.1.0.830', 'windows-x64', missingPath)
    ).resolves.toBe(false)
    expect(core.warning).toHaveBeenCalledWith(
      expect.stringContaining('Failed to restore from cache')
    )
  })

  it('saves an existing SDK directory', async () => {
    const sdkDir = path.join(tempRoot, '6.1.0.830')
    fs.mkdirSync(sdkDir, { recursive: true })
    saveCacheMock.mockResolvedValue(42)

    await saveSdkToCache('6.1.0.830', 'linux-x64', sdkDir)

    expect(saveCacheMock).toHaveBeenCalledWith(
      [sdkDir],
      'ohos-sdk-6.1.0.830-linux-x64'
    )
  })

  it('skips saving when the path is missing', async () => {
    const missingPath = path.join(tempRoot, 'missing')

    await saveSdkToCache('6.1.0.830', 'linux-x64', missingPath)

    expect(saveCacheMock).not.toHaveBeenCalled()
    expect(core.warning).toHaveBeenCalledWith(
      expect.stringContaining('Cache path does not exist')
    )
  })

  it('does not fail the action when save throws', async () => {
    const sdkDir = path.join(tempRoot, '6.1.0.830')
    fs.mkdirSync(sdkDir, { recursive: true })
    saveCacheMock.mockRejectedValue(new Error('cache quota exceeded'))

    await expect(
      saveSdkToCache('6.1.0.830', 'linux-x64', sdkDir)
    ).resolves.toBeUndefined()
    expect(core.warning).toHaveBeenCalledWith(
      expect.stringContaining('Failed to save to cache')
    )
  })
})
