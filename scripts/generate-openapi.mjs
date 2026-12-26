import { writeFileSync } from 'node:fs'
import { createOpenApiDocument } from '../dist-api/app.js'

const document = createOpenApiDocument({
  checkDatabase: async () => {},
  checkStorage: async () => {},
  definitions: { getLatest: async () => null, save: async () => null },
  auth: { devAdminEnabled: false, nodeEnv: 'production' },
})
writeFileSync('docs/api/openapi.json', `${JSON.stringify(document, null, 2)}\n`)
