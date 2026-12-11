import { useEffect, useMemo, useRef, useState } from 'react'
import {
  createKaprodiLecturer,
  deleteKaprodiLecturer,
  getKaprodiLecturerImportTemplate,
  getKaprodiLecturers,
  importKaprodiLecturers,
  previewKaprodiLecturerImport,
  updateKaprodiLecturer,
} from '../../services/lecturerService.js'

const MAX_IMPORT_BYTES = 5 * 1024 * 1024

const EMPTY_FORM = {
  full_name: '',
  lecturer_number: '',
  faculty: '',
  study_program: '',
  max_quota: '0',
  is_active: true,
  email: '',
}

function apiMessage(error, fallback = 'Terjadi kesalahan. Silakan coba lagi.') {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && detail.length > 0 && typeof detail[0]?.msg === 'string') return detail[0].msg
  return fallback
}

function valueOrFallback(value) {
  if (value === null || value === undefined || value === '') return 'Belum tersedia'
  return String(value)
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function importErrorInfo(error, fallback = 'Gagal memproses file import.') {
  if (!error?.response) return { message: 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.', errors: [] }
  const detail = error.response?.data?.detail
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    return {
      message: typeof detail.message === 'string' && detail.message.trim() ? detail.message : fallback,
      errors: Array.isArray(detail.errors)
        ? detail.errors
            .filter((item) => item && typeof item.message === 'string')
            .map((item) => ({ row: item.row, message: item.message }))
        : [],
    }
  }
  return { message: apiMessage(error, fallback), errors: [] }
}

function quota(row) { return row?.quota ?? {} }
function maxQuota(row) { return Number(quota(row).max_quota ?? row?.max_quota ?? 0) }
function usedQuota(row) { return Number(quota(row).used_quota ?? row?.used_quota ?? 0) }
function remainingQuota(row) {
  const remaining = quota(row).remaining_quota ?? row?.remaining_quota
  if (remaining !== undefined && remaining !== null) return Number(remaining)
  return Math.max(maxQuota(row) - usedQuota(row), 0)
}
function statusOf(row) {
  if (!row?.is_active) return 'Nonaktif'
  return remainingQuota(row) > 0 ? 'Tersedia' : 'Penuh'
}
function normalizeForm(row = {}) {
  return {
    full_name: row.full_name || '',
    lecturer_number: row.lecturer_number || '',
    faculty: row.faculty || '',
    study_program: row.study_program || '',
    max_quota: String(maxQuota(row)),
    is_active: Boolean(row.is_active ?? true),
    email: row.email || '',
  }
}

function Field({ label, name, value, onChange, type = 'text', required = false, disabled = false }) {
  return (
    <label className="block min-w-0">
      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{label}{required ? ' *' : ''}</span>
      <input name={name} type={type} value={value} onChange={(e) => onChange(name, type === 'checkbox' ? e.target.checked : e.target.value)} required={required} disabled={disabled} className="mt-2 w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm text-brand-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50" />
    </label>
  )
}

function DetailField({ label, value }) {
  return <div className="min-w-0 rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{label}</p><p className="mt-1 break-words text-sm font-medium text-brand-900">{valueOrFallback(value)}</p></div>
}

function ModalShell({ title, description, children, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-brand-950/40 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="my-4 w-full max-w-2xl rounded-2xl border border-brand-100 bg-white shadow-soft" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-brand-100 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-serif text-lg font-semibold text-brand-900">{title}</h2>
            {description ? <p className="mt-1 text-sm leading-6 text-brand-500">{description}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-brand-500 hover:bg-[#F7F2EA]" aria-label="Tutup">x</button>
        </div>
        <div className="px-5 py-5 sm:px-6">{children}</div>
      </div>
    </div>
  )
}

export default function DataDosenPage() {
  const [lecturers, setLecturers] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [mode, setMode] = useState(null)
  const [addTab, setAddTab] = useState('manual')
  const [editingId, setEditingId] = useState(null)
  const [editingRow, setEditingRow] = useState(null)
  const [original, setOriginal] = useState(EMPTY_FORM)
  const [draft, setDraft] = useState(EMPTY_FORM)
  const [detail, setDetail] = useState(null)
  const [importFile, setImportFile] = useState(null)
  const [importPreview, setImportPreview] = useState(null)
  const [importError, setImportError] = useState('')
  const [importErrors, setImportErrors] = useState([])
  const [importNotice, setImportNotice] = useState('')
  const [previewing, setPreviewing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importConfirmed, setImportConfirmed] = useState(false)
  const fileInputRef = useRef(null)

  // Hapus dosen per baris (konfirmasi aman)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deletingId, setDeletingId] = useState(null)

  async function load() {
    setLoading(true); setError('')
    try { const data = await getKaprodiLecturers(); setLecturers(Array.isArray(data) ? data : []) }
    catch (err) { setError(apiMessage(err, 'Gagal memuat data dosen.')) }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase(); if (!q) return lecturers
    return lecturers.filter((l) => String(l.full_name || '').toLowerCase().includes(q) || String(l.lecturer_number || '').toLowerCase().includes(q))
  }, [lecturers, search])

  function clearMessages() { setError(''); setNotice('') }
  function resetImportState() {
    setImportFile(null)
    setImportPreview(null)
    setImportError('')
    setImportErrors([])
    setImportNotice('')
    setImportConfirmed(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }
  function openAdd() { clearMessages(); resetImportState(); setOriginal(EMPTY_FORM); setDraft(EMPTY_FORM); setEditingId(null); setEditingRow(null); setAddTab('manual'); setMode('add') }
  function openEdit(row) { clearMessages(); resetImportState(); const form = normalizeForm(row); setOriginal(form); setDraft(form); setEditingId(row.id); setEditingRow(row); setMode('edit') }
  function openDetail(row) { clearMessages(); resetImportState(); setDetail(row); setMode('detail') }
  function cancelEdit() { setDraft(original); setError(''); setMode(null); setEditingId(null); setEditingRow(null); setOriginal(EMPTY_FORM); resetImportState() }
  function close() { setMode(null); setEditingId(null); setEditingRow(null); setOriginal(EMPTY_FORM); setDraft(EMPTY_FORM); setDetail(null); clearMessages(); resetImportState(); setDeleteTarget(null) }

  function openDelete(row) {
    clearMessages()
    setDeleteTarget(row)
    setMode('delete')
  }

  async function confirmDelete() {
    if (!deleteTarget || deletingId) return
    const target = deleteTarget
    setDeletingId(target.id)
    clearMessages()
    try {
      await deleteKaprodiLecturer(target.id)
      await load()
      setDeleteTarget(null)
      setMode(null)
      setNotice(`Dosen "${target.full_name}" (${target.lecturer_number}) berhasil dihapus.`)
    } catch (err) {
      setError(apiMessage(err, 'Gagal menghapus data dosen.'))
    } finally {
      setDeletingId(null)
    }
  }
  function change(name, value) { setDraft((prev) => ({ ...prev, [name]: value })) }

  function changeImportFile(event) {
    const file = event.target.files?.[0] ?? null
    setImportPreview(null)
    setImportError('')
    setImportErrors([])
    setImportNotice('')
    setImportConfirmed(false)
    if (!file) { setImportFile(null); return }
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setImportFile(null)
      setImportError('Format file harus .xlsx. File .xls atau format lain tidak didukung.')
      event.target.value = ''
      return
    }
    if (file.size === 0) {
      setImportFile(null)
      setImportError('File Excel kosong.')
      event.target.value = ''
      return
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setImportFile(null)
      setImportError('Ukuran file melebihi batas 5 MB.')
      event.target.value = ''
      return
    }
    setImportFile(file)
  }

  async function downloadTemplate() {
    setImportError(''); setImportErrors([]); setImportNotice('')
    try {
      const blob = await getKaprodiLecturerImportTemplate()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'template-import-dosen.xlsx'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setImportNotice('Template import berhasil diunduh.')
    } catch (err) {
      const info = importErrorInfo(err, 'Gagal mengunduh template import.')
      setImportError(info.message)
      setImportErrors(info.errors)
    }
  }

  async function previewImport() {
    if (!importFile || previewing || importing) return
    setPreviewing(true); setImportError(''); setImportErrors([]); setImportNotice(''); setImportConfirmed(false)
    try {
      const data = await previewKaprodiLecturerImport(importFile)
      setImportPreview(data)
      setImportNotice(`Pratinjau selesai: ${data.valid_rows} baris valid dan ${data.invalid_rows} baris bermasalah.`)
    } catch (err) {
      const info = importErrorInfo(err, 'Gagal membaca file Excel.')
      setImportPreview(null)
      setImportError(info.message)
      setImportErrors(info.errors)
    } finally {
      setPreviewing(false)
    }
  }

  async function runImport() {
    if (!importFile || !importPreview || importPreview.invalid_rows > 0 || !importConfirmed || importing) return
    setImporting(true); setImportError(''); setImportErrors([])
    try {
      const result = await importKaprodiLecturers(importFile)
      await load()
      close()
      setNotice(result?.message || `${result?.imported ?? 0} data dosen berhasil diimpor.`)
    } catch (err) {
      const info = importErrorInfo(err, 'Gagal menyimpan hasil import data dosen.')
      setImportError(info.message)
      setImportErrors(info.errors)
    } finally {
      setImporting(false)
    }
  }

  async function save(e) {
    e.preventDefault(); if (saving) return
    const max = Number(draft.max_quota); const currentUsed = mode === 'edit' ? usedQuota(editingRow) : 0
    if (!Number.isInteger(max) || max < 0) { setError('Kuota maksimal harus bilangan bulat minimal 0.'); return }
    if (max < currentUsed) { setError('Kuota maksimal tidak boleh lebih kecil dari kuota terpakai.'); return }
    setSaving(true); clearMessages()
    const payload = { full_name: draft.full_name.trim(), lecturer_number: draft.lecturer_number.trim(), email: draft.email.trim() || null, faculty: draft.faculty.trim() || null, study_program: draft.study_program.trim() || null, is_active: Boolean(draft.is_active), max_quota: max }
    const wasEdit = mode === 'edit'
    try {
      if (wasEdit && editingId) await updateKaprodiLecturer(editingId, payload)
      else await createKaprodiLecturer(payload)
      await load(); close(); setNotice(wasEdit ? 'Perubahan dosen berhasil disimpan.' : 'Dosen berhasil ditambahkan.')
    } catch (err) { setError(apiMessage(err, 'Gagal menyimpan data dosen.')) }
    finally { setSaving(false) }
  }

  const importContent = (
    <div className="space-y-4">
      <div className="rounded-xl border border-brand-100 bg-[#FCFAF6] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-brand-900">1. Siapkan file Excel</p>
            <p className="mt-1 text-xs leading-5 text-brand-500">Gunakan template resmi agar nama kolom sesuai. Maksimal 5 MB dan 1000 baris data.</p>
          </div>
          <button type="button" onClick={downloadTemplate} className="rounded-lg border border-brand-200 bg-white px-3 py-2 text-xs font-semibold text-brand-800 hover:bg-brand-50">Unduh Template</button>
        </div>
        <label className="mt-3 block">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">File Excel (.xlsx)</span>
          <input ref={fileInputRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={changeImportFile} className="mt-2 block w-full cursor-pointer rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm text-brand-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
        </label>
        {importFile ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-brand-600">
            <span className="max-w-full break-all font-semibold text-brand-900">{importFile.name}</span>
            <span>{formatFileSize(importFile.size)}</span>
            <button type="button" onClick={previewImport} disabled={previewing || importing} className="rounded-lg bg-brand-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{previewing ? 'Membaca...' : importPreview ? 'Pratinjau Ulang' : 'Pratinjau Data'}</button>
          </div>
        ) : null}
      </div>

      {importError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert" aria-live="assertive">
          <p>{importError}</p>
          {importErrors.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5">{importErrors.map((item, index) => <li key={`${item.row}-${index}`}>Baris {item.row}: {item.message}</li>)}</ul> : null}
        </div>
      ) : null}
      {importNotice ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-700" role="status" aria-live="polite">{importNotice}</div> : null}

      {importPreview ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-brand-900">2. Pratinjau Data</p>
            <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">Total: {importPreview.total_rows}</span>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Valid: {importPreview.valid_rows}</span>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${importPreview.invalid_rows ? 'border-red-200 bg-red-50 text-red-700' : 'border-brand-200 bg-brand-50 text-brand-600'}`}>Bermasalah: {importPreview.invalid_rows}</span>
          </div>
          <div className="max-h-72 overflow-auto rounded-xl border border-brand-100">
            <table className="w-full min-w-[900px] border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[#F7F2EA] text-[10px] uppercase tracking-[0.1em] text-brand-500">
                <tr>
                  <th className="px-3 py-2">Baris</th>
                  <th className="px-3 py-2">NIP</th>
                  <th className="px-3 py-2">Nama Dosen</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Fakultas</th>
                  <th className="px-3 py-2">Program Studi</th>
                  <th className="px-3 py-2">Kuota</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100">
                {importPreview.rows.map((row) => (
                  <tr key={row.row} className={row.errors?.length ? 'bg-red-50/70' : ''}>
                    <td className="px-3 py-2 text-brand-500">{row.row}</td>
                    <td className="px-3 py-2 font-medium text-brand-900">{valueOrFallback(row.lecturer_number)}</td>
                    <td className="px-3 py-2 text-brand-900">{valueOrFallback(row.full_name)}</td>
                    <td className="px-3 py-2 text-brand-700">{valueOrFallback(row.email)}</td>
                    <td className="px-3 py-2 text-brand-700">{valueOrFallback(row.faculty)}</td>
                    <td className="px-3 py-2 text-brand-700">{valueOrFallback(row.study_program)}</td>
                    <td className="px-3 py-2 text-brand-700">{row.max_quota ?? '-'}</td>
                    <td className="px-3 py-2 text-brand-700">{row.is_active ? 'Aktif' : 'Nonaktif'}</td>
                    <td className={`px-3 py-2 ${row.errors?.length ? 'font-medium text-red-700' : 'text-emerald-700'}`}>{row.errors?.length ? row.errors.join('; ') : 'Valid'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {importPreview.invalid_rows > 0 ? <p className="text-xs leading-5 text-red-700">Perbaiki baris bermasalah pada file lalu unggah ulang. Import tidak dapat dilanjutkan selama masih ada baris tidak valid.</p> : null}
          {importPreview.invalid_rows === 0 && importPreview.valid_rows > 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="text-sm font-semibold text-emerald-900">3. Konfirmasi Import</p>
              <label className="mt-2 flex items-start gap-2 text-sm leading-6 text-emerald-900">
                <input type="checkbox" checked={importConfirmed} onChange={(e) => setImportConfirmed(e.target.checked)} disabled={importing} className="mt-1 size-4 accent-[#6f4a2d]" />
                <span>Saya sudah memeriksa pratinjau dan yakin menyimpan {importPreview.valid_rows} data dosen ke database.</span>
              </label>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <button type="button" onClick={close} disabled={importing} className="rounded-lg border border-brand-200 bg-white px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Batal</button>
                <button type="button" onClick={runImport} disabled={!importConfirmed || importing} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{importing ? 'Menyimpan...' : `Import ${importPreview.valid_rows} Data`}</button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )

  const manualForm = (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Nama lengkap" name="full_name" value={draft.full_name} onChange={change} required /></div>
        <Field label="NIP" name="lecturer_number" value={draft.lecturer_number} onChange={change} required />
        <Field label="Email" name="email" type="email" value={draft.email} onChange={change} />
        <Field label="Fakultas" name="faculty" value={draft.faculty} onChange={change} required />
        <Field label="Program studi" name="study_program" value={draft.study_program} onChange={change} required />
        <Field label="Kuota maksimal" name="max_quota" type="number" value={draft.max_quota} onChange={change} required />
        <div className="flex items-end"><label className="flex min-h-[42px] items-center gap-2 rounded-xl border border-brand-200 px-3 py-2.5 text-sm text-brand-800"><input type="checkbox" checked={draft.is_active} onChange={(e) => change('is_active', e.target.checked)} className="size-4 accent-[#6f4a2d]" />Status aktif</label></div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={cancelEdit} disabled={saving} className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Batalkan perubahan</button>
        <button type="submit" disabled={saving} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{saving ? 'Menyimpan...' : 'Simpan perubahan'}</button>
      </div>
    </form>
  )

  return (
    <div className="min-w-0 space-y-6 overflow-x-hidden">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Data Dosen</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">Kelola identitas dosen pembimbing dan kuota bimbingan. Dosen tidak memerlukan akun login.</p></div><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={openAdd} className="inline-flex items-center justify-center rounded-xl bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800">Tambah Dosen</button></div></header>
      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{error}</div> : null}
      {notice ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-700" role="status">{notice}</div> : null}
      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="border-b border-brand-100 px-5 py-4 sm:px-6"><label><span className="sr-only">Cari nama atau NIP</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama atau NIP..." className="w-full rounded-xl border border-brand-200 bg-[#FCFAF6] px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" /></label></div>
        <div className="overflow-x-auto px-5 py-5 sm:px-6">
          {loading ? <p className="rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Memuat data dosen...</p> : filtered.length === 0 ? <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Belum ada data dosen yang cocok.</p> : (
            <table className="min-w-[1250px] w-full border-collapse text-left text-sm"><thead><tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500"><th className="px-3 py-3">No</th><th className="px-3 py-3">Nama Dosen</th><th className="px-3 py-3">NIP</th><th className="px-3 py-3">Fakultas</th><th className="px-3 py-3">Program Studi</th><th className="px-3 py-3">Kuota Maksimal</th><th className="px-3 py-3">Kuota Terpakai</th><th className="px-3 py-3">Sisa Kuota</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Aksi</th></tr></thead><tbody className="divide-y divide-brand-100">{filtered.map((row, idx) => <tr key={row.id} className="align-top"><td className="px-3 py-4 text-brand-500">{idx + 1}</td><td className="px-3 py-4 font-medium text-brand-900">{valueOrFallback(row.full_name)}</td><td className="px-3 py-4 text-brand-700">{valueOrFallback(row.lecturer_number)}</td><td className="px-3 py-4 text-brand-700">{valueOrFallback(row.faculty)}</td><td className="px-3 py-4 text-brand-700">{valueOrFallback(row.study_program)}</td><td className="px-3 py-4">{maxQuota(row)}</td><td className="px-3 py-4">{usedQuota(row)}</td><td className="px-3 py-4">{remainingQuota(row)}</td><td className="px-3 py-4"><span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusOf(row) === 'Tersedia' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : statusOf(row) === 'Penuh' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-brand-100 bg-brand-50 text-brand-600'}`}>{statusOf(row)}</span></td><td className="px-3 py-4"><div className="flex flex-wrap gap-2"><button type="button" onClick={() => openDetail(row)} className="rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50">Detail</button><button type="button" onClick={() => openEdit(row)} className="rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-50">Edit</button><button type="button" onClick={() => openDelete(row)} disabled={deletingId === row.id} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60">Hapus</button></div></td></tr>)}</tbody></table>
          )}
        </div>
      </section>

      {mode === 'detail' ? <ModalShell title="Detail Dosen" description="Informasi dosen dan kuota bimbingan." onClose={close}><div className="grid gap-4 sm:grid-cols-2"><DetailField label="Nama Dosen" value={detail?.full_name} /><DetailField label="NIP" value={detail?.lecturer_number} /><DetailField label="Fakultas" value={detail?.faculty} /><DetailField label="Program Studi" value={detail?.study_program} /><DetailField label="Email" value={detail?.email} /><DetailField label="Kuota Maksimal" value={maxQuota(detail)} /><DetailField label="Kuota Terpakai" value={usedQuota(detail)} /><DetailField label="Sisa Kuota" value={remainingQuota(detail)} /><DetailField label="Status" value={statusOf(detail)} /></div></ModalShell> : null}

      {mode === 'edit' ? <ModalShell title="Edit Dosen" description="Kelola identitas dosen dan kuota. Kuota terpakai diisi sistem dan tidak dapat diedit." onClose={cancelEdit}>{manualForm}</ModalShell> : null}

      {mode === 'add' ? (
        <ModalShell title="Tambah Dosen" description="Pilih metode penambahan dosen. Tambah manual atau import Excel menggunakan alur Thesora yang sudah ada." onClose={cancelEdit}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-brand-100 bg-[#FCFAF6] p-1 sm:grid-cols-2" role="tablist" aria-label="Metode tambah dosen">
              <button
                type="button"
                role="tab"
                aria-selected={addTab === 'manual'}
                onClick={() => setAddTab('manual')}
                className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition ${addTab === 'manual' ? 'bg-brand-900 text-white shadow-sm' : 'text-brand-700 hover:bg-white'}`}
              >
                Tambah Manual
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={addTab === 'excel'}
                onClick={() => setAddTab('excel')}
                className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition ${addTab === 'excel' ? 'bg-brand-900 text-white shadow-sm' : 'text-brand-700 hover:bg-white'}`}
              >
                Import Excel
              </button>
            </div>
            {addTab === 'manual' ? manualForm : importContent}
          </div>
        </ModalShell>
      ) : null}

      {mode === 'delete' && deleteTarget ? (
        <ModalShell title="Hapus Dosen" description="Aksi ini akan menghapus data dosen yang dipilih. Tindakan tidak dapat dibatalkan." onClose={() => { if (!deletingId) close() }}>
          <div className="space-y-4">
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">
              <p className="font-semibold">Anda akan menghapus dosen berikut:</p>
              <p className="mt-2"><span className="text-red-700/80">Nama:</span> <span className="font-semibold text-red-900">{deleteTarget.full_name || '-'}</span></p>
              <p><span className="text-red-700/80">NIP/Nomor Dosen:</span> <span className="font-semibold text-red-900">{deleteTarget.lecturer_number || '-'}</span></p>
              <p className="mt-2 text-xs leading-5 text-red-700">Kuota dosen terkait akan diperiksa. Jika dosen masih memiliki riwayat/penugasan pembimbing atau relasi yang harus dipertahankan, penghapusan akan diblokir dan data tidak berubah.</p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={close} disabled={Boolean(deletingId)} className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Batal</button>
              <button type="button" onClick={confirmDelete} disabled={Boolean(deletingId)} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">{deletingId ? 'Menghapus...' : 'Hapus Dosen'}</button>
            </div>
          </div>
        </ModalShell>
      ) : null}
    </div>
  )
}
