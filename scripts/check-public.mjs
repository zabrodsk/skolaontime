// Run on the Git index. Never print file contents, even on failure.
import { execFileSync } from 'node:child_process'
const git = (...args) => execFileSync('git', args, { maxBuffer: 8 * 1024 * 1024 })
const files = git('ls-files', '-z').toString().split('\0').filter(Boolean)
let failed = false
for (const name of files) {
  const unexpected = /(^|\/)(\.env[^/]*|\.local|node_modules|xcuserdata|DerivedData|\.build|dist|.*\.(ipa|mobileprovision|p8|p12|pem|cer|key|db|log|xcuserstate|xcarchive|xcresult|app|sqlite|zip))(\/|$)/i.test(name)
  const data = git('show', ':' + name)
  const personal = !data.includes(0) && [
    /\/(Users|home)\/[a-zA-Z0-9._-]+\//, /-----BEGIN (?:EC |RSA )?PRIVATE KEY-----/,
    /\bDEVELOPMENT_TEAM\s*=\s*[A-Z0-9]{10}\b/, /\b[0-9A-F]{8}-[0-9A-F]{16}\b/i,
    /\b(?:ghp_|github_pat_)[a-zA-Z0-9_]{20,}/
  ].some(r => r.test(data.toString()))
  if (unexpected || personal) {
    console.error('Review before sharing:',name)
    failed = true
  }
}
if (failed) process.exitCode = 1
else console.log(files.length, 'tracked paths checked')
