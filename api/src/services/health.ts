export type CheckStatus = 'ok' | 'error'

export interface HealthResult {
  status: 'ok' | 'degraded'
  checks: {
    database: CheckStatus
    storage: CheckStatus
  }
}

export interface HealthDependencies {
  checkDatabase: () => Promise<void>
  checkStorage: () => Promise<void>
}

async function runCheck(check: () => Promise<void>): Promise<CheckStatus> {
  try {
    await check()
    return 'ok'
  } catch {
    return 'error'
  }
}

export async function getHealth(deps: HealthDependencies): Promise<HealthResult> {
  const [database, storage] = await Promise.all([
    runCheck(deps.checkDatabase),
    runCheck(deps.checkStorage),
  ])
  return {
    status: database === 'ok' && storage === 'ok' ? 'ok' : 'degraded',
    checks: { database, storage },
  }
}

export async function checkStorageEndpoint(endpoint: string): Promise<void> {
  // Any HTTP response proves the S3-compatible endpoint is reachable;
  // an unauthenticated request is expected to be rejected by the server.
  await fetch(endpoint, { signal: AbortSignal.timeout(3000) })
}
