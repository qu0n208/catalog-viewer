import { spawn, type ChildProcess } from 'node:child_process'
import { get } from 'node:http'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isViewerPath } from '../../scripts/viewer-path.mjs'
import { viewerRoute } from '../entry-server'

describe('isViewerPath', () => {
  it('matches viewerRoute for viewer and non-viewer paths', () => {
    const paths = [
      '/',
      '/en',
      '/records/abc',
      '/en/records/abc',
      '/admin/records',
      '/en/admin/records',
      '/about',
      '/records',
      '/records/a/b',
      '/enx',
    ]
    for (const path of paths) {
      expect(isViewerPath(path), path).toBe(viewerRoute(path) !== null)
    }
  })
})

describe('serve-web with a missing SSR bundle', () => {
  let child: ChildProcess
  let workDir: string
  let base: string


// node:http instead of fetch: the MSW setup intercepts fetch in tests.
function request(path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    get(`${base}${path}`, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString() }),
      )
    }).on('error', reject)
  })
}

  beforeAll(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'serve-web-'))
    await mkdir(join(workDir, 'dist'))
    await writeFile(join(workDir, 'dist', 'index.html'), '<html>spa</html>')
    // No dist-ssr: loading the SSR bundle fails, as in a misconfigured
    // deployment. Port 0 is not usable (serve-web logs no port), so pick
    // a high fixed port unlikely to collide in CI.
    const port = 41739
    base = `http://127.0.0.1:${port}`
    child = spawn(
      process.execPath,
      [join(process.cwd(), 'scripts', 'serve-web.mjs')],
      {
        cwd: workDir,
        env: { ...process.env, WEB_PORT: String(port), WEB_HOST: '127.0.0.1' },
        stdio: 'ignore',
      },
    )
    for (let attempt = 0; attempt < 50; attempt += 1) {
      try {
        await request('/admin/records')
        return
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
    throw new Error('serve-web did not start')
  })

  afterAll(async () => {
    child.kill()
    await rm(workDir, { recursive: true, force: true })
  })

  it('answers 500 on viewer paths instead of SPA 200', async () => {
    for (const path of ['/', '/en', '/records/some-id', '/en/records/some-id']) {
      const response = await request(path)
      expect(response.status, path).toBe(500)
    }
  })

  it('keeps the SPA fallback for admin paths', async () => {
    const response = await request('/admin/records')
    expect(response.status).toBe(200)
    expect(response.body).toContain('spa')
  })
})
