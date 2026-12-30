import { writeFileSync } from 'node:fs'
import { createOpenApiDocument } from '../dist-api/app.js'

const document = createOpenApiDocument({
  checkDatabase: async () => {},
  checkStorage: async () => {},
  definitions: { getLatest: async () => null, save: async () => null },
  records: {
    create: async () => { throw new Error('not used') },
    getById: async () => null,
    update: async () => null,
    updateStatus: async () => null,
    list: async () => [],
  },
  users: new Proxy({}, { get: () => async () => null }),
  auth: { devAdminEnabled: false, nodeEnv: 'production' },
})
writeFileSync('docs/api/openapi.json', `${JSON.stringify(document, null, 2)}\n`)
