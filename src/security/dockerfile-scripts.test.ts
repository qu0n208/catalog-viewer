import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const dockerfile = readFileSync('Dockerfile', 'utf8')

function localImports(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen
  seen.add(file)
  const source = readFileSync(file, 'utf8')
  for (const match of source.matchAll(/from\s+'(\.\/[^']+\.mjs)'/g)) {
    if (match[1]) localImports(`scripts/${match[1].slice(2)}`, seen)
  }
  return seen
}

describe('web image scripts', () => {
  it('copies serve-web and every local module it imports into the web image', () => {
    for (const file of localImports('scripts/serve-web.mjs')) {
      expect(dockerfile).toContain(file)
    }
  })
})
