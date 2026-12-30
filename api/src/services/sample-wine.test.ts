import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { definitionDocumentSchema } from './definition-schema.js'
import { validateRecordValues } from './record-validation.js'

const sampleDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'samples',
  'wine-regions',
)
const definition = JSON.parse(readFileSync(join(sampleDir, 'definition.json'), 'utf8'))
const records = JSON.parse(readFileSync(join(sampleDir, 'records.json'), 'utf8')) as Record<
  string,
  unknown
>[]

describe('wine region sample', () => {
  it('definition passes schema validation with a map list', () => {
    const parsed = definitionDocumentSchema.parse(definition)
    expect(parsed.display.list.format).toBe('map')
    expect(parsed.recordTypes.parent.fields.map((field) => field.id)).toContain('location')
  })

  it('every region record passes publish-time validation and has a location', () => {
    const parsed = definitionDocumentSchema.parse(definition)
    expect(records.length).toBeGreaterThanOrEqual(5)
    for (const values of records) {
      expect(
        validateRecordValues(parsed.recordTypes.parent.fields, values, {
          requireRequired: true,
        }),
      ).toEqual([])
      expect(values.location).toMatchObject({
        latitude: expect.any(Number),
        longitude: expect.any(Number),
      })
    }
  })
})
