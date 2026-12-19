import * as core from '@actions/core'
import * as fs from 'fs'
import * as path from 'path'
import { getPlatform } from './utils'
import { resolveVersion } from './version'
import { createEnvConfig, setupEnvironment, setOutputs } from './environment'
import { getMissingSdkPaths, installSdk } from './installer'
import { restoreSdkFromCache, saveSdkToCache } from './cache'

async function run(): Promise<void> {
  try {
    // Get inputs
    const versionInput = core.getInput('version')
    const githubToken = core.getInput('github-token')
    if (githubToken) {
      // Used only by this process for authenticated manifest API requests.
      // Unlike core.exportVariable, this is not exposed to later steps.
      process.env.GITHUB_TOKEN = githubToken
    }

    // Detect platform
    core.info('Detecting platform...')
    const platform = getPlatform()
    core.info(`Detected platform: ${platform}`)

    // Get repository info - use specific repo for version manifest
    // The manifest is in hhtczengjing/ohos_command_line_tools
    const manifestOwner = 'hhtczengjing'
    const manifestRepo = 'ohos_command_line_tools'

    // Resolve version
    core.info('Resolving version...')
    const version = await resolveVersion(versionInput, manifestOwner, manifestRepo)

    // Create environment config
    const envConfig = createEnvConfig(version)
    const commandLineToolsDir = envConfig.commandLineToolDir

    // Try to restore from cache
    const versionDir = path.dirname(commandLineToolsDir)
    let source: 'existing' | 'cache' | 'fresh' = 'fresh'

    const hasValidSdk = (): boolean =>
      fs.existsSync(commandLineToolsDir) &&
      getMissingSdkPaths(commandLineToolsDir).length === 0

    if (hasValidSdk()) {
      core.info('A complete SDK installation already exists, using it')
      source = 'existing'
    } else {
      if (fs.existsSync(versionDir)) {
        core.warning('Existing SDK installation is incomplete, removing it')
        fs.rmSync(versionDir, { recursive: true, force: true })
      }

      // Try cache restore even when versionDir does not exist yet.
      const cacheHit = await restoreSdkFromCache(version, platform, versionDir)

      if (cacheHit && hasValidSdk()) {
        source = 'cache'
      } else {
        if (cacheHit) {
          core.warning('Restored cache is incomplete, removing it and reinstalling')
          fs.rmSync(versionDir, { recursive: true, force: true })
        }

        // Install SDK
        core.info('Installing SDK...')
        await installSdk(version, platform, manifestOwner, manifestRepo)

        // Save to cache
        await saveSdkToCache(version, platform, versionDir)
      }
    }

    // Setup environment
    core.info('Setting up environment variables...')
    setupEnvironment(envConfig)

    // Set outputs
    setOutputs(envConfig)

    core.info(`✓ SDK setup completed (${source})`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    core.setFailed(message)
  }
}

run()
