declare module 'pg' {
  export interface QueryResult {
    rows: unknown[]
  }

  export class Pool {
    constructor(options: { connectionString: string })
    query(text: string): Promise<QueryResult>
    end(): Promise<void>
  }
}
