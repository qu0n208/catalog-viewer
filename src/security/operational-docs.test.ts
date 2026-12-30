import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

// Enforces scripts/check-operational-docs.mjs in the existing CI
// build job (a required check), so the pull request template,
// procedure-document structure, environment boundary table,
// normal-update checklist, and fixed-port assignments cannot drift
// silently and no workflow change is needed for those checks.
const script = join(process.cwd(), 'scripts/check-operational-docs.mjs')

function runCheck(
  root: string,
  env: Record<string, string> = {},
  args: string[] = [root],
): { ok: boolean; output: string } {
  try {
    const output = execFileSync(process.execPath, [script, ...args], {
      encoding: 'utf8',
      env: { ...process.env, ...env },
    })
    return { ok: true, output }
  } catch (error) {
    const e = error as { stdout?: string; stderr?: string }
    return { ok: false, output: `${e.stdout ?? ''}${e.stderr ?? ''}` }
  }
}

const procedure = [
  '開始状態',
  '前提',
  '実行場所',
  '手順',
  '期待結果',
  '停止条件',
  '失敗時の戻し方',
].join('\n')

const boundary =
  '| 場所 | 動くもの | 接続先 | データ保存先 | 認証情報 |\n|---|---|---|---|---|\n'

const update = '通常更新時の点検\nマイグレーション\n既存データ\n切り戻し\n'

const prTemplate = [
  '## 受け入れ基準と検証対応',
  '検証方法・テストケース',
  '検証環境',
  '## 公式資料・代替案・適用条件',
  '公式資料:',
  '推奨案と推奨理由:',
  '代替案:',
  '適用条件・制約:',
  '## 手順書の実証状態',
  '実証済み / 未実証 / 該当なし',
  '## 未検証事項',
  '区分（致命的 / 条件付き / 後回し可 / 情報のみ）',
  '確認すべきマイルストーン',
  '未確認のまま止める作業',
].join('\n')

describe('operational docs guard', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  function makeTree(overrides: Record<string, string> = {}): string {
    const root = mkdtempSync(join(tmpdir(), 'operational-docs-'))
    tempDirs.push(root)
    const files: Record<string, string> = {
      '.github/pull_request_template.md': prTemplate,
      'CONTRIBUTING.md': `${procedure}\n${update}`,
      'docs/template-usage.md': `${procedure}\n${boundary}`,
      'vite.config.ts':
        'export default { server: { port: 5173 }, preview: { port: 4173 } }\n',
      '.devcontainer/devcontainer.json': '{ "forwardPorts": [5173] }\n',
      ...overrides,
    }
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(join(root, file, '..'), { recursive: true })
      writeFileSync(join(root, file), content)
    }
    return root
  }

  it('passes on the current repository tree', () => {
    expect(runCheck(process.cwd()).ok).toBe(true)
  })

  it('passes on a complete synthetic tree', () => {
    expect(runCheck(makeTree()).ok).toBe(true)
  })

  it('fails when the pull request template loses a verification field', () => {
    const root = makeTree({
      '.github/pull_request_template.md': prTemplate.replace('検証環境', ''),
    })
    const result = runCheck(root)
    expect(result.ok).toBe(false)
    expect(result.output).toContain('検証環境')
  })

  it('fails when a procedure document loses its stop conditions', () => {
    const root = makeTree({
      'docs/template-usage.md': `${procedure.replace('停止条件', '')}\n${boundary}`,
    })
    const result = runCheck(root)
    expect(result.ok).toBe(false)
    expect(result.output).toContain('停止条件')
  })

  it('fails when the boundary table loses data or credential columns', () => {
    const root = makeTree({
      'docs/template-usage.md': `${procedure}\n| 場所 | 動くもの | 接続先 |\n`,
    })
    const result = runCheck(root)
    expect(result.ok).toBe(false)
    expect(result.output).toContain('データ保存先')
  })

  it('fails when the normal-update checklist loses existing data', () => {
    const root = makeTree({
      'CONTRIBUTING.md': `${procedure}\n${update.replace('既存データ', '')}`,
    })
    const result = runCheck(root)
    expect(result.ok).toBe(false)
    expect(result.output).toContain('既存データ')
  })

  it('fails when a fixed host port serves conflicting purposes', () => {
    const root = makeTree({
      'vite.config.ts':
        'export default { server: { port: 4173 }, preview: { port: 4173 } }\n',
      '.devcontainer/devcontainer.json': '{ "forwardPorts": [4173] }\n',
    })
    const result = runCheck(root)
    expect(result.ok).toBe(false)
    expect(result.output).toContain('4173')
  })

  it('validates a pull request body when PR_BODY is supplied', () => {
    expect(runCheck(process.cwd(), { PR_BODY: prTemplate }, ['--pr-body']).ok).toBe(
      true,
    )
    const result = runCheck(process.cwd(), { PR_BODY: '## 概要\n' }, ['--pr-body'])
    expect(result.ok).toBe(false)
    expect(result.output).toContain('受け入れ基準')
  })
})
