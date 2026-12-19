import * as path from 'path'
import * as core from '@actions/core'
import { createEnvConfig, setupEnvironment } from '../environment'

jest.mock('@actions/core', () => ({
  info: jest.fn(),
  warning: jest.fn(),
  debug: jest.fn(),
  exportVariable: jest.fn(),
  addPath: jest.fn(),
  setOutput: jest.fn()
}))

describe('Environment configuration', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('uses tool/node/bin on POSIX', () => {
    const config = createEnvConfig('6.1.0.830', 'darwin')

    expect(config.nodeHome).toBe(
      path.join(config.commandLineToolDir, 'tool', 'node')
    )
    expect(config.nodeBinDir).toBe(path.join(config.nodeHome, 'bin'))
  })

  it('uses tool/node itself on Windows because node.exe is not in bin', () => {
    const config = createEnvConfig('6.1.0.830', 'win32')

    expect(config.nodeHome).toBe(
      path.join(config.commandLineToolDir, 'tool', 'node')
    )
    expect(config.nodeBinDir).toBe(config.nodeHome)
  })

  it('exports HOS_SDK_HOME, DEVECO_SDK_HOME and platform-specific PATH entries', () => {
    const config = createEnvConfig('6.1.0.830', 'win32')

    setupEnvironment(config)

    expect(core.exportVariable).toHaveBeenCalledWith('HOS_SDK_HOME', config.hosSdkHome)
    expect(core.exportVariable).toHaveBeenCalledWith(
      'DEVECO_SDK_HOME',
      config.hosSdkHome
    )
    expect(core.exportVariable).toHaveBeenCalledWith('HDC_HOME', config.hdcHome)
    expect(core.exportVariable).toHaveBeenCalledWith('NODE_HOME', config.nodeHome)
    expect(core.addPath).toHaveBeenCalledWith(
      path.join(config.commandLineToolDir, 'bin')
    )
    expect(core.addPath).toHaveBeenCalledWith(config.hdcHome)
    expect(core.addPath).toHaveBeenCalledWith(config.nodeBinDir)
  })
})
