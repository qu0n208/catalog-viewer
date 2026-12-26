declare module 'pg' {
  export interface QueryResult<Row = unknown> {
    rows: Row[]
  }

  export interface PoolClient {
    query<Row = unknown>(
      text: string,
      params?: unknown[],
    ): Promise<QueryResult<Row>>
    release(error?: Error): void
  }

  export class Pool {
    constructor(options: { connectionString: string; options?: string })
    query<Row = unknown>(
      text: string,
      params?: unknown[],
    ): Promise<QueryResult<Row>>
    connect(): Promise<PoolClient>
    end(): Promise<void>
  }
}
