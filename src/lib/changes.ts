import { supabase } from './supabase'

type Table = 'purchases' | 'purchase_lines' | 'payments'

// Admin changes apply immediately; employee changes become a request for the admin.
export async function changeRecord(isAdmin: boolean, table: Table, id: string, action: 'update' | 'delete', changes: Record<string, unknown> | null, reason = '') {
  if (isAdmin) {
    const { error } = await supabase.rpc('apply_change', { p_table: table, p_id: id, p_action: action, p_changes: changes ?? {} })
    if (error) throw error
    return 'applied' as const
  }
  const { error } = await supabase.from('edit_requests').insert({ table_name: table, record_id: id, action, changes, reason: reason || null })
  if (error) throw error
  return 'requested' as const
}
