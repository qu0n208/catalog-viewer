import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const dependabot = readFileSync('.github/dependabot.yml', 'utf8')
const security = readFileSync('SECURITY.md', 'utf8')

describe('dependabot image coverage', () => {
  it('covers the devcontainer, app Dockerfile and compose services', () => {
    expect(dependabot).toContain('package-ecosystem: docker\n    directory: /.devcontainer')
    expect(dependabot).toContain('package-ecosystem: docker\n    directory: /')
    expect(dependabot).toContain('package-ecosystem: docker-compose\n    directory: /')
  })

  it('records the Trivy baseline without suppressing detection', () => {
    expect(security).toContain('HIGH 22件 / CRITICAL 0件')
    expect(security).toContain('検知を例外ファイル等で止めて正常に見せる対応はせず')
  })
})
