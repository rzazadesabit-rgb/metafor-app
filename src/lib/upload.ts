import { supabase } from './supabase'

export function safeName(name: string) {
  return name.normalize('NFKD').replace(/[^\w.-]+/g, '_').slice(-80)
}

// Stores each file in "<project code>/<purchase no>/<file>" and records it in documents.
export async function uploadDocuments(files: File[], projectCode: string, projectId: string, purchaseId: string, purchaseNo: string) {
  const errors: string[] = []
  for (const f of files) {
    const path = `${projectCode}/${purchaseNo}/${Date.now()}-${safeName(f.name)}`
    const up = await supabase.storage.from('documents').upload(path, f, { contentType: f.type || undefined })
    if (up.error) { errors.push(`${f.name}: ${up.error.message}`); continue }
    const ins = await supabase.from('documents').insert({ purchase_id: purchaseId, project_id: projectId, storage_path: path, file_name: f.name })
    if (ins.error) errors.push(`${f.name}: ${ins.error.message}`)
  }
  return errors
}

export async function openDocument(path: string) {
  const { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 300)
  if (error || !data) { alert(error?.message ?? 'Could not open file'); return }
  window.open(data.signedUrl, '_blank')
}
