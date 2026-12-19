// Generated from setup.sql with tests/generate.ts. Writes require the RPC.
export type Json = null | string | number | boolean | Json[] | { [key: string]: Json | undefined }
type ReadTable<T> = { Row: T; Insert: never; Update: never; Relationships: [] }
export type Database = {
  public: {
    Tables: {
      audit_logs: ReadTable<{
        id: string
        business: string
        created_by: string
        created_at: string
        action: string
        record_id: string
        prior: Json
        current_value: Json
      }>
      businesses: ReadTable<{
        id: string
        name: string
        currency: string
        zone: string
        week: number
        revision: number
        created_by: string
        created_at: string
        updated_at: string
      }>
      categories: ReadTable<{
        id: string
        business: string
        name: string
        direction: 'credit' | 'debit'
        color: string
        icon: string
        position: number
        archived: boolean
        created_by: string
        created_at: string
        updated_at: string
      }>
      transactions: ReadTable<{
        id: string
        business: string
        day: string
        category: string
        direction: 'credit' | 'debit'
        amount: number
        description: string
        deleted: boolean
        created_by: string
        created_at: string
        updated_at: string
      }>
    }
    Views: Record<never, never>
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
    Functions: {
      cash_read: { Args: { b: string | null; op: string; p?: Json }; Returns: Json }
      cash_write: {
        Args: { b: string | null; op: string; p: Json; expected: number | null }
        Returns: string
      }
    }
  }
}
