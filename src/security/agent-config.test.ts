import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

type AllowlistEntry = string | { path: string; reason?: string }

describe('agent config guard', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  function makeTree(files: string[], allowlist?: AllowlistEntry[]): string {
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
        JSON.stringify({
          allowed: allowlist.map((entry) =>
            typeof entry === 'string' ? { path: entry, reason: 'test' } : entry,
          ),
        }),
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

  // Case variants resolve to the real config paths on
  // case-insensitive filesystems (macOS / Windows defaults).
  it.each([
    '.Claude/settings.json',
    '.VSCODE/tasks.json',
    '.github/setup.JS',
    '.GITHOOKS/pre-commit',
    'Claude.MD',
    'sub/.MCP.JSON',
  ])('fails on case variant %s', (path) => {
    const result = runCheck(makeTree([path]))
    expect(result.ok).toBe(false)
    expect(result.output).toContain(path)
  })

  it.each([
    'CLAUDE.md',
    'GEMINI.md',
    '.cursorrules',
    '.mcp.json',
    'sub/CLAUDE.md',
    'sub/.mcp.json',
    '.codex/config.toml',
    'sub/.codex/config.toml',
    '.windsurf/rules/x.md',
    '.github/muse-instructions.md',
    '.github/instructions/x.instructions.md',
    '.github/actions/x/action.yml',
  ])('fails when %s exists', (path) => {
    const result = runCheck(makeTree([path]))
    expect(result.ok).toBe(false)
    expect(result.output).toContain(path)
  })

  it.each([
    'CLAUDE.md',
    '.mcp.json',
    '.codex/config.toml',
    '.github/actions/x/action.yml',
  ])('allows %s when listed in the allowlist with a reason', (path) => {
    expect(runCheck(makeTree([path], [path])).ok).toBe(true)
  })

  it('allows the existing legitimate paths only via the allowlist', () => {
    const files = ['.vscode/extensions.json', '.githooks/pre-push']
    expect(runCheck(makeTree(files, files)).ok).toBe(true)
    // Without allowlist entries they are forbidden like any other
    // .vscode/ or .githooks/ path, so the reason validation applies.
    const result = runCheck(makeTree(files))
    expect(result.ok).toBe(false)
    expect(result.output).toContain('.vscode/extensions.json')
    expect(result.output).toContain('.githooks/pre-push')
  })

  it('allows a forbidden path listed in the allowlist', () => {
    const root = makeTree(['.claude/settings.json'], ['.claude/settings.json'])
    expect(runCheck(root).ok).toBe(true)
  })

  it.each([
    { path: '.claude/settings.json' },
    { path: '.claude/settings.json', reason: '' },
    { path: '.claude/settings.json', reason: '   ' },
  ])('rejects an allowlist entry without a reason: %j', (entry) => {
    const result = runCheck(makeTree(['.claude/settings.json'], [entry]))
    expect(result.ok).toBe(false)
    expect(result.output).toContain('reason')
  })

  it.each([
    '.claude/*',
    '../outside.json',
    '.claude/../secret.json',
    '/etc/passwd',
    '.claude\\settings.json',
  ])('rejects a malformed allowlist path: %s', (path) => {
    const result = runCheck(makeTree(['.claude/settings.json'], [path]))
    expect(result.ok).toBe(false)
    expect(result.output).toContain('allowlist')
  })

  it('rejects duplicate allowlist entries', () => {
    const root = makeTree(
      ['.claude/settings.json'],
      ['.claude/settings.json', '.Claude/Settings.json'],
    )
    const result = runCheck(root)
    expect(result.ok).toBe(false)
    expect(result.output).toContain('duplicate')
  })

  // The PR-diff warning workflow duplicates the pattern list in
  // shell; assert it covers every guarded path plus the warning-only
  // targets so the two lists cannot drift apart (Issue #96).
  it('warning workflow patterns cover the guard and warning-only targets', () => {
    const workflow = readFileSync(
      join(process.cwd(), '.github/workflows/agent-config-warning.yml'),
      'utf8',
    )
    const caseLine = workflow
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.endsWith(')') && line.includes('|'))
    expect(caseLine).toBeDefined()
    const patterns = new Set(
      (caseLine ?? '').replace(/\)$/, '').split('|'),
    )
    const expected = [
      // Warning-only targets that legitimately exist.
      'AGENTS.md',
      '.github/workflows/*',
      '.devcontainer/*',
      'scripts/agent-config-allowlist.json',
      'scripts/check-agent-config.mjs',
      // Guarded agent config directories, root and nested.
      '.claude/*',
      '*/.claude/*',
      '.gemini/*',
      '*/.gemini/*',
      '.cursor/*',
      '*/.cursor/*',
      '.continue/*',
      '*/.continue/*',
      '.codex/*',
      '*/.codex/*',
      '.windsurf/*',
      '*/.windsurf/*',
      '.aider*',
      '*/.aider*',
      // Guarded instruction / MCP files, root and nested.
      'CLAUDE.md',
      '*/CLAUDE.md',
      'GEMINI.md',
      '*/GEMINI.md',
      '.cursorrules',
      '*/.cursorrules',
      '.mcp.json',
      '*/.mcp.json',
      // Guarded .github paths (shell * also matches /).
      '.github/*.js',
      '.github/*.mjs',
      '.github/*.cjs',
      '.github/*.sh',
      '.github/*.ps1',
      '.github/muse-instructions.md',
      '.github/instructions/*',
      '.github/actions/*',
      '.vscode/*',
      '.githooks/*',
    ]
    for (const pattern of expected) {
      expect(patterns.has(pattern), `missing warning pattern: ${pattern}`).toBe(true)
    }
    // Workflow-command property values must be escaped.
    expect(workflow).toContain('%25')
    expect(workflow).toContain('%2C')
    expect(workflow).toContain('%3A')
  })
})
