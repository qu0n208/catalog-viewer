#!/usr/bin/env node
/**
 * Mechanical checks for operational documentation that otherwise
 * drifts silently:
 *
 * - the pull request template keeps fields for acceptance criteria,
 *   verification method/environment, official sources and
 *   alternatives, procedure proof, and unverified-item classification;
 * - designated procedure documents state their starting state,
 *   prerequisites, execution location, procedure, expected result,
 *   stop conditions, and rollback;
 * - the environment boundary table names data locations and
 *   credentials, and the normal-update checklist covers migrations
 *   and existing data;
 * - fixed host ports are not assigned to conflicting purposes.
 *
 * The same check is asserted in
 * src/security/operational-docs.test.ts so the existing CI build job
 * enforces it without workflow changes. With --pr-body, the script
 * instead validates the required sections of PR_BODY; wiring that
 * mode into CI needs a workflow step because only the workflow sees
 * the pull request event payload.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PR_TEMPLATE_MARKERS = [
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
]

export const PROCEDURE_MARKERS = [
  '開始状態',
  '前提',
  '実行場所',
  '手順',
  '期待結果',
  '停止条件',
  '失敗時の戻し方',
]

export const BOUNDARY_MARKERS = [
  '| 場所 | 動くもの | 接続先 | データ保存先 | 認証情報 |',
]

export const UPDATE_MARKERS = [
  '通常更新時の点検',
  'マイグレーション',
  '既存データ',
  '切り戻し',
]

const PROCEDURE_DOCS = [
  'CONTRIBUTING.md',
  'docs/template-usage.md',
  'docs/reference-smoke.md',
  'docs/backup-restore-check.md',
  'docs/reference-deployment.md',
]

export function findMissingMarkers(text, markers) {
  return markers.filter((marker) => !text.includes(marker))
}

export function findDuplicatePorts(assignments) {
  const byPort = new Map()
  for (const assignment of assignments) {
    const purposes = byPort.get(assignment.port) ?? new Set()
    purposes.add(assignment.purpose)
    byPort.set(assignment.port, purposes)
  }
  return [...byPort.entries()]
    .filter(([, purposes]) => purposes.size > 1)
    .map(([port, purposes]) => ({ port, purposes: [...purposes].sort() }))
}

function read(root, relPath) {
  return readFileSync(join(root, relPath), 'utf8')
}

function requireMarkers(errors, root, relPath, markers, label) {
  if (!existsSync(join(root, relPath))) {
    errors.push(`${relPath}: missing ${label} document`)
    return
  }
  for (const marker of findMissingMarkers(read(root, relPath), markers)) {
    errors.push(`${relPath}: missing ${label} marker: ${marker}`)
  }
}

function portAssignments(root) {
  const assignments = []
  const vite = read(root, 'vite.config.ts')
  const server = vite.match(/server:\s*\{[\s\S]*?port:\s*(\d+)/)
  const preview = vite.match(/preview:\s*\{[\s\S]*?port:\s*(\d+)/)
  if (server) assignments.push({ port: Number(server[1]), purpose: 'dev-server' })
  // Preview and the Compose web service are alternative ways to serve
  // the same screen and are not run at the same time, so they share
  // one purpose group; every other fixed host port must be unique.
  if (preview) assignments.push({ port: Number(preview[1]), purpose: 'web-screen' })

  const devcontainer = read(root, '.devcontainer/devcontainer.json')
  const forwarded = devcontainer.match(/"forwardPorts":\s*\[([^\]]*)\]/)
  if (forwarded) {
    for (const match of forwarded[1].matchAll(/\d+/g)) {
      const port = Number(match[0])
      // Forwarding reaches the dev server; it is not a second server.
      if (!server || port !== Number(server[1])) {
        assignments.push({ port, purpose: 'devcontainer-forward' })
      }
    }
  }

  if (existsSync(join(root, 'compose.yaml'))) {
    const compose = read(root, 'compose.yaml')
    for (const match of compose.matchAll(/"127\.0\.0\.1:(\d+):(\d+)"/g)) {
      const hostPort = Number(match[1])
      const containerPort = Number(match[2])
      assignments.push({
        port: hostPort,
        purpose: containerPort === 4173 ? 'web-screen' : `compose-${containerPort}`,
      })
    }
  }
  return assignments
}

export function collectOperationalDocErrors(root) {
  const errors = []
  requireMarkers(
    errors,
    root,
    '.github/pull_request_template.md',
    PR_TEMPLATE_MARKERS,
    'pull request template',
  )
  for (const relPath of PROCEDURE_DOCS) {
    if (existsSync(join(root, relPath))) {
      requireMarkers(errors, root, relPath, PROCEDURE_MARKERS, 'procedure')
    }
  }
  const boundaryDoc = existsSync(join(root, 'docs/reference-smoke.md'))
    ? 'docs/reference-smoke.md'
    : 'docs/template-usage.md'
  requireMarkers(errors, root, boundaryDoc, BOUNDARY_MARKERS, 'environment boundary')
  requireMarkers(errors, root, 'CONTRIBUTING.md', UPDATE_MARKERS, 'normal update')
  if (existsSync(join(root, 'docs/reference-deployment.md'))) {
    requireMarkers(
      errors,
      root,
      'docs/reference-deployment.md',
      UPDATE_MARKERS,
      'normal update',
    )
  }
  for (const duplicate of findDuplicatePorts(portAssignments(root))) {
    errors.push(
      `fixed host port ${duplicate.port} is assigned to multiple purposes: ${duplicate.purposes.join(', ')}`,
    )
  }
  return errors
}

export function collectPullRequestBodyErrors(body) {
  const errors = []
  for (const marker of findMissingMarkers(body, PR_TEMPLATE_MARKERS)) {
    errors.push(`pull request body: missing marker: ${marker}`)
  }
  return errors
}

function main() {
  if (process.argv.includes('--pr-body')) {
    const errors = collectPullRequestBodyErrors(process.env.PR_BODY ?? '')
    if (errors.length > 0) {
      console.error(errors.join('\n'))
      process.exit(1)
    }
    console.log('pull request body OK')
    return
  }
  const root =
    process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..')
  const errors = collectOperationalDocErrors(root)
  if (errors.length > 0) {
    console.error(errors.join('\n'))
    process.exit(1)
  }
  console.log('operational docs OK')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
