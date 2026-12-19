import {
  clearManifestCache,
  getVersionManifest,
  VersionManifest
} from '../manifest'

const manifest: VersionManifest = {
  buildVersion: '6.1.0.830',
  platforms: {
    'linux-x64': {
      downloadUrl: 'https://example.com/sdk.zip',
      packageName: 'sdk.zip',
      sha256: 'abc'
    }
  }
}

function httpResponse(status: number, body: unknown): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text
  } as Response
}

describe('Manifest fetching', () => {
  let fetchMock: jest.SpyInstance

  beforeEach(() => {
    clearManifestCache()
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
    clearManifestCache()
  })

  it('fetches a raw manifest once and caches it in memory', async () => {
    fetchMock.mockResolvedValue(httpResponse(200, manifest))

    const first = await getVersionManifest('6.1.0.830', 'owner', 'repo')
    const second = await getVersionManifest('6.1.0.830', 'owner', 'repo')

    expect(first).toEqual(manifest)
    expect(second).toBe(first)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toContain(
      'raw.githubusercontent.com/owner/repo/master/versions/6.1.0.830.json'
    )
  })

  it('falls back to the GitHub contents API after raw 404s', async () => {
    const apiContent = Buffer.from(JSON.stringify(manifest)).toString('base64')

    fetchMock
      .mockResolvedValueOnce(httpResponse(404, 'not found'))
      .mockResolvedValueOnce(httpResponse(404, 'not found'))
      .mockResolvedValueOnce(
        httpResponse(200, { type: 'file', content: apiContent })
      )

    const result = await getVersionManifest('6.1.0.830', 'owner', 'repo')

    expect(result).toEqual(manifest)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[2][0]).toContain(
      'api.github.com/repos/owner/repo/contents/versions/6.1.0.830.json'
    )
  })

  it('rejects a manifest without a platforms object', async () => {
    fetchMock
      .mockResolvedValueOnce(httpResponse(200, { buildVersion: '6.1.0.830' }))
      .mockResolvedValueOnce(
        httpResponse(200, {
          type: 'file',
          content: Buffer.from(JSON.stringify({ buildVersion: '6.1.0.830' })).toString(
            'base64'
          )
        })
      )

    await expect(
      getVersionManifest('6.1.0.830', 'owner', 'repo')
    ).rejects.toThrow(/missing a valid "platforms" object/)
  })
})
