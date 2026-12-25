const { execFileSync } = require('node:child_process')
if (process.env.RENDER === 'true' || process.env.ENABLE_STUDIO === 'true') {
  execFileSync(
    process.execPath,
    [process.env.npm_execpath, 'ci', '--omit=dev', '--no-audit', '--no-fund'],
    { cwd: require('node:path').resolve(__dirname, '../../../tutor'), stdio: 'inherit' }
  )
}
