// npm test: the real desktop window against a real local server, with throwaway settings.
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import electron from 'electron'
const out = mkdtempSync(join(tmpdir(), 'relay-desktop-'))
console.log('Pictures and log:', out)
spawn(electron, ['main.cjs'], { cwd: import.meta.dirname, stdio: 'inherit', env: { ...process.env, RELAY_TEST: out } }).on('exit', code => {
  let lines = []; try { lines = readFileSync(join(out, 'log.txt'), 'utf8').split('\n').filter(Boolean) } catch { /* it never got that far */ }
  const good = lines.filter(l => l.startsWith('ok')).length, bad = lines.filter(l => /^(not ok|fail|bad|x )/i.test(l))
  console.log(bad.join('\n') || 'Nothing failed.', `\n${good} of ${good + bad.length} checks passed.`)
  process.exit(code || bad.length || !good ? 1 : 0)
})
