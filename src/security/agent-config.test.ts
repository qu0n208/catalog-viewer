import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

// Enforces scripts/check-agent-config.mjs in the existing CI build job
// (a required check), so suspicious agent / IDE config paths fail CI
// without workflow changes. See SECURITY.md for the exception
// procedure (allowlist entry with a reason, reviewed in the same PR).
const script = join(process.cwd(), 'scripts/check-agent-config.mjs')

function runCheck(root: string): { ok: boolean; output: string } {
  try {
    const output = execFileSync(process.execPath, [script, root], { encoding: 'utf8' })
    return { ok: true, output }
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string }
    return { ok: false, output: `${e.stdout ?? ''}${e.stderr ?? ''}` }
  }
}

describe('agent config guard', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  function makeTree(files: string[], allowlist?: string[]): string {
    const root = mkdtempSync(join(tmpdir(), 'agent-config-'))
    tempDirs.push(root)
    for (const file of files) {
      mkdirSync(join(root, file, '..'), { recursive: true })
      writeFileSync(join(root, file), '{}\n')
    }
    if (allowlist) {
      mkdirSync(join(root, 'scripts'), { recursive: true })
      writeFileSync(
        join(root, 'scripts/agent-config-allowlist.json'),
        JSON.stringify({ allowed: allowlist.map((path) => ({ path, reason: 'test' })) }),
      )
    }
    return root
  }

  it('passes on the current repository tree', () => {
    expect(runCheck(process.cwd()).ok).toBe(true)
  })

  it.each([
    '.claude/settings.json',
    '.gemini/settings.json',
    '.cursor/rules/x.mdc',
    '.continue/config.json',
    '.aider.conf.yml',
    '.github/setup.js',
    '.github/scripts/run.sh',
    '.vscode/tasks.json',
    '.vscode/launch.json',
    '.githooks/pre-commit',
  ])('fails when %s exists', (path) => {
    const result = runCheck(makeTree([path]))
    expect(result.ok).toBe(false)
    expect(result.output).toContain(path)
  })

  it('allows the existing legitimate paths', () => {
    const root = makeTree(['.vscode/extensions.json', '.githooks/pre-push'])
    expect(runCheck(root).ok).toBe(true)
  })

  it('allows a forbidden path listed in the allowlist', () => {
    const root = makeTree(['.claude/settings.json'], ['.claude/settings.json'])
    expect(runCheck(root).ok).toBe(true)
  })
})
