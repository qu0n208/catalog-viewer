#!/usr/bin/env node
/**
 * Seeds the wine-region sample (samples/wine-regions) into a running API:
 * imports the definition, then creates and publishes each region record.
 *
 * Intended for a local reference configuration with the development
 * administrator enabled (DEV_ADMIN_ENABLED=true). Re-running duplicates
 * records, so use an empty or disposable environment.
 */
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const baseUrl = (process.env.API_BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '')
const sampleDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'samples', 'wine-regions')
const headers = { 'content-type': 'application/json', 'x-dev-admin': '1' }

async function request(path, init = {}) {
  const res = await fetch(`${baseUrl}${path}`, { ...init, headers })
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error(`${init.method ?? 'GET'} ${path} failed: ${res.status} ${JSON.stringify(body)}`)
  }
  return body
}

const definition = JSON.parse(await readFile(join(sampleDir, 'definition.json'), 'utf8'))
const records = JSON.parse(await readFile(join(sampleDir, 'records.json'), 'utf8'))

const current = await request('/definition')
const imported = await request('/definition/import', {
  method: 'POST',
  body: JSON.stringify({ expectedVersion: current.version, document: definition }),
})
console.log(`definition imported as version ${imported.version}`)

for (const values of records) {
  const created = await request('/records', {
    method: 'POST',
    body: JSON.stringify({ values }),
  })
  await request(`/records/${created.id}/publish`, { method: 'POST' })
  console.log(`published ${values.name} (${created.id})`)
}
console.log(`done: ${records.length} wine regions published`)
