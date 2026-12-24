import type { FieldPacket, QueryOptions, QueryResult } from 'mysql2/promise';

// Sorgu değerleri çalışma anında toplanan `unknown[]` listeleridir; mysql2 3.27 bunu tür düzeyinde kabul etmiyor.
declare module 'mysql2/promise' {
  interface Connection {
    execute<T extends QueryResult>(sql: string | QueryOptions, values?: unknown): Promise<[T, FieldPacket[]]>;
  }
}
