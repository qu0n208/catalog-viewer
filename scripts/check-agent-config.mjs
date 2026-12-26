#!/usr/bin/env node
/**
 * Fail when suspicious agent / IDE configuration paths exist in the
 * tree (AI agent config poisoning guard, Issues #85 and #96).
 *
 * Forbidden by default, matched case-insensitively so case variants
 * cannot slip past on case-insensitive filesystems: agent config
 * directories (.claude/, .gemini/, .cursor/, .continue/, .codex/,
 * .windsurf/) at any depth, instruction / MCP files (CLAUDE.md,
 * GEMINI.md, .cursorrules, .mcp.json) at any depth, .aider* files,
 * loader scripts under .github/ (*.js/*.mjs/*.cjs/*.sh/*.ps1),
 * Copilot instruction paths (.github/muse-instructions.md,
 * .github/instructions/, .github/actions/), VS Code settings
 * (.vscode/*), and git hooks (.githooks/*).
 *
 * Legitimate additions are allowed only by adding the exact path
 * with a non-empty reason to scripts/agent-config-allowlist.json in
 * the same PR, so the exception itself is reviewed. This includes
 * the pre-existing .vscode/extensions.json and .githooks/pre-push:
 * removing their allowlist entries makes this check fail. Malformed
 * allowlist entries (missing reason, wildcards, absolute paths,
 * "..", backslashes, duplicates) fail the check instead of silently
 * exempting paths. Run via `npm run check:agent-config`; the same
 * check is asserted in src/security/agent-config.test.ts so the
 * existing CI build job (a required check) enforces it without
 * workflow changes. That test also asserts the PR-diff warning
 * workflow (.github/workflows/agent-config-warning.yml) covers the
 * same paths, so the two pattern lists cannot drift apart.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const FORBIDDEN_DIRS = new Set([
  '.claude',
  '.gemini',
  '.cursor',
  '.continue',
  '.codex',
  '.windsurf',
])
const FORBIDDEN_FILES = new Set(['claude.md', 'gemini.md', '.cursorrules', '.mcp.json'])
const LOADER_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.sh', '.ps1'])
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git', 'test-results'])

function isForbidden(relPath) {
  const lower = relPath.toLowerCase()
  const parts = lower.split('/')
  const name = parts[parts.length - 1]
  if (parts.some((part) => FORBIDDEN_DIRS.has(part))) return true
  if (FORBIDDEN_FILES.has(name)) return true
  if (name.startsWith('.aider')) return true
  if (parts[0] === '.github') {
    if (LOADER_EXTENSIONS.has(name.slice(name.lastIndexOf('.')))) return true
    if (lower === '.github/muse-instructions.md') return true
    if (parts[1] === 'instructions' || parts[1] === 'actions') return true
  }
  if (parts[0] === '.vscode' || parts[0] === '.githooks') return true
  return false
}

function walk(root, dir, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name.toLowerCase())) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(root, full, files)
    else files.push(relative(root, full).split(sep).join('/'))
  }
  return files
}

/**
 * Validate allowlist entries. Returns { allowed, errors } where
 * allowed is a Set of lowercased exact paths from valid entries and
 * errors describes every malformed entry.
 */
export function validateAllowlist(entries) {
  const allowed = new Set()
  const errors = []
  if (!Array.isArray(entries)) {
    return { allowed, errors: ['allowlist "allowed" must be an array'] }
  }
  entries.forEach((entry, index) => {
    const label = `allowlist entry ${index}`
    if (entry === null || typeof entry !== 'object') {
      errors.push(`${label}: must be an object with "path" and "reason"`)
      return
    }
    const { path, reason } = entry
    if (typeof path !== 'string' || path.trim() === '') {
      errors.push(`${label}: "path" must be a non-empty string`)
      return
    }
    if (/[*?[\]]/.test(path)) {
      errors.push(`${label}: "path" must be an exact path, not a wildcard: ${path}`)
      return
    }
    if (path.startsWith('/') || /^[a-zA-Z]:/.test(path)) {
      errors.push(`${label}: "path" must be relative, not absolute: ${path}`)
      return
    }
    if (path.includes('\\')) {
      errors.push(`${label}: "path" must use "/" separators, not backslashes: ${path}`)
      return
    }
    if (path.split('/').some((part) => part === '..' || part === '' || part === '.')) {
      errors.push(`${label}: "path" must not contain "..", "." or empty segments: ${path}`)
      return
    }
    if (typeof reason !== 'string' || reason.trim() === '') {
      errors.push(`${label}: "reason" must be a non-empty string: ${path}`)
      return
    }
    const key = path.toLowerCase()
    if (allowed.has(key)) {
      errors.push(`${label}: duplicate "path": ${path}`)
      return
    }
    allowed.add(key)
  })
  return { allowed, errors }
}

function loadAllowlist(root) {
  const allowlistFile = join(root, 'scripts/agent-config-allowlist.json')
  if (!existsSync(allowlistFile)) return { allowed: new Set(), errors: [] }
  let parsed
  try {
    parsed = JSON.parse(readFileSync(allowlistFile, 'utf8'))
  } catch {
    return { allowed: new Set(), errors: ['allowlist is not valid JSON'] }
  }
  return validateAllowlist(parsed?.allowed)
}

export function findViolations(root) {
  const { allowed } = loadAllowlist(root)
  return walk(root, root, []).filter(
    (path) => isForbidden(path) && !allowed.has(path.toLowerCase()),
  )
}

export function checkAgentConfig(root) {
  const { errors } = loadAllowlist(root)
  return { violations: findViolations(root), allowlistErrors: errors }
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url)
if (isMain) {
  const root = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..')
  const { violations, allowlistErrors } = checkAgentConfig(root)
  if (allowlistErrors.length > 0) {
    console.error('Invalid scripts/agent-config-allowlist.json entries:')
    for (const error of allowlistErrors) console.error(`  ${error}`)
    console.error(
      'Each exception needs an exact relative path and a non-empty reason ' +
        '(see SECURITY.md). Fix or remove the entries above.',
    )
  }
  if (violations.length > 0) {
    console.error('Suspicious agent / IDE config paths found:')
    for (const path of violations) console.error(`  ${path}`)
    console.error(
      'If this addition is intentional, add the exact path with a reason to ' +
        'scripts/agent-config-allowlist.json in the same PR and state in the PR ' +
        'description that hooks / auto-execution / external sending were checked ' +
        '(see SECURITY.md). Otherwise remove the files.',
    )
  }
  if (violations.length > 0 || allowlistErrors.length > 0) process.exit(1)
  console.log('agent config check OK: no forbidden agent / IDE config paths')
}
