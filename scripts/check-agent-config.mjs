#!/usr/bin/env node
/**
 * Fail when suspicious agent / IDE configuration paths exist in the
 * tree (AI agent config poisoning guard, Issue #85).
 *
 * Forbidden by default: agent config directories (.claude/, .gemini/,
 * .cursor/, .continue/), .aider* files, loader scripts under .github/
 * (*.js/*.mjs/*.cjs/*.sh/*.ps1), VS Code auto-run settings (.vscode/*
 * other than extensions.json), and git hooks other than the existing
 * pre-push hook.
 *
 * Legitimate additions are allowed only by adding the exact path with
 * a reason to scripts/agent-config-allowlist.json in the same PR, so
 * the exception itself is reviewed. Run via
 * `npm run check:agent-config`; the same check is asserted in
 * src/security/agent-config.test.ts so the existing CI build job
 * (a required check) enforces it without workflow changes.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const FORBIDDEN_DIRS = new Set(['.claude', '.gemini', '.cursor', '.continue'])
const LOADER_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.sh', '.ps1'])
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git', 'test-results'])

function isForbidden(relPath) {
  const parts = relPath.split('/')
  const name = parts[parts.length - 1]
  if (parts.some((part) => FORBIDDEN_DIRS.has(part))) return true
  if (name.startsWith('.aider')) return true
  if (parts[0] === '.github' && LOADER_EXTENSIONS.has(name.slice(name.lastIndexOf('.')))) {
    return true
  }
  if (parts[0] === '.vscode' && relPath !== '.vscode/extensions.json') return true
  if (parts[0] === '.githooks' && relPath !== '.githooks/pre-push') return true
  return false
}

function walk(root, dir, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(root, full, files)
    else files.push(relative(root, full).split(sep).join('/'))
  }
  return files
}

export function findViolations(root) {
  const allowlistFile = join(root, 'scripts/agent-config-allowlist.json')
  const allowed = new Set(
    existsSync(allowlistFile)
      ? JSON.parse(readFileSync(allowlistFile, 'utf8')).allowed.map((entry) => entry.path)
      : [],
  )
  return walk(root, root, []).filter((path) => isForbidden(path) && !allowed.has(path))
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url)
if (isMain) {
  const root = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..')
  const violations = findViolations(root)
  if (violations.length > 0) {
    console.error('Suspicious agent / IDE config paths found:')
    for (const path of violations) console.error(`  ${path}`)
    console.error(
      'If this addition is intentional, add the exact path with a reason to ' +
        'scripts/agent-config-allowlist.json in the same PR and state in the PR ' +
        'description that hooks / auto-execution / external sending were checked ' +
        '(see SECURITY.md). Otherwise remove the files.',
    )
    process.exit(1)
  }
  console.log('agent config check OK: no forbidden agent / IDE config paths')
}
