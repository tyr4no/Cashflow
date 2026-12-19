import { database } from './db'
import { writeFileSync } from 'node:fs'
const { db } = await database()
const { rows } = await db.query<{ table_name: string; column_name: string; data_type: string }>(
  `select table_name,column_name,data_type from information_schema.columns where table_schema='public' order by table_name,ordinal_position`,
)
const tables = [...new Set(rows.map((r) => r.table_name))].map(
  (name) =>
    name +
    ': ReadTable<{' +
    rows
      .filter((r) => r.table_name === name)
      .map(
        (r) =>
          r.column_name +
          ': ' +
          (['bigint', 'integer', 'numeric'].includes(r.data_type)
            ? 'number'
            : r.data_type === 'boolean'
              ? 'boolean'
              : r.data_type === 'jsonb'
                ? 'Json'
                : r.column_name === 'direction'
                  ? "'credit'|'debit'"
                  : 'string'),
      )
      .join(';') +
    '}>',
)
writeFileSync(
  'src/database.ts',
  `// Generated from setup.sql with tests/generate.ts. Writes require the RPC.
export type Json = null|string|number|boolean|Json[]|{[key:string]:Json|undefined}
type ReadTable<T>={Row:T;Insert:never;Update:never;Relationships:[]}
export type Database={public:{Tables:{${tables.join(';')}};Views:Record<never,never>;Enums:Record<never,never>;CompositeTypes:Record<never,never>;Functions:{
cash_read:{Args:{b:string|null;op:string;p?:Json};Returns:Json}
cash_write:{Args:{b:string|null;op:string;p:Json;expected:number|null};Returns:string}
}}}`,
)
await db.close()
