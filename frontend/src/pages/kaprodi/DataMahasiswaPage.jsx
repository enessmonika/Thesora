import { useEffect, useMemo, useRef, useState } from 'react'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import StudentPhoto from '../../components/common/StudentPhoto.jsx'
import {
  createKaprodiStudent,
  getKaprodiStudent,
  getKaprodiStudentImportTemplate,
  getKaprodiStudents,
  importKaprodiStudents,
  previewKaprodiStudentImport,
  resetKaprodiStudentPassword,
  updateKaprodiStudent,
} from '../../services/kaprodiService.js'

const MAX_IMPORT_BYTES = 5 * 1024 * 1024

const EMPTY_FORM = {
  full_name: '',
  student_number: '',
  faculty: '',
  study_program: '',
  cohort_year: '',
  date_of_birth: '',
  email: '',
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

function apiMessage(error, fallback = 'Terjadi kesalahan. Silakan coba lagi.') {
  const status = error?.response?.status
  // Pesan sesi kedaluwarsa dibuat jelas; autentikasi/JWT tidak diubah.
  if (status === 401) return 'Sesi login Anda sudah berakhir. Silakan login ulang, lalu simpan kembali data mahasiswa.'
  if (status === 403) return 'Anda tidak memiliki akses untuk melakukan tindakan ini.'
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0]
    if (typeof first?.msg === 'string') return first.msg
  }
  return fallback
}

function valueOrFallback(value) {
  if (value === null || value === undefined || value === '') return 'Belum tersedia'
  return String(value)
}

function formatDate(value) {
  if (!value) return 'Belum tersedia'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return valueOrFallback(value)
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

function normalizeForm(row = {}) {
  return {
    full_name: row.full_name || row.name || '',
    student_number: row.student_number || '',
    faculty: row.faculty || '',
    study_program: row.study_program || '',
    cohort_year: row.cohort_year ? String(row.cohort_year) : '',
    date_of_birth: row.date_of_birth ? String(row.date_of_birth).slice(0, 10) : '',
    email: row.email || row.user?.email || '',
  }
}

function Field({ label, name, value, onChange, type = 'text', required = false, disabled = false, placeholder = '' }) {
  return (
    <label className="block min-w-0">
      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{label}{required ? ' *' : ''}</span>
      <input
        type={type}
        name={name}
        value={value}
        onChange={(e) => onChange(name, e.target.value)}
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        className="mt-2 w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm text-brand-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50 disabled:text-brand-500"
      />
    </label>
  )
}

function DetailField({ label, value }) {
  return (
    <div className="min-w-0 rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{label}</p>
      <p className="mt-1 break-words text-sm font-medium text-brand-900">{valueOrFallback(value)}</p>
    </div>
  )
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

export default function DataMahasiswaPage() {
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [modalError, setModalError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [mode, setMode] = useState(null) // 'add' | 'edit' | 'detail'
  const [addTab, setAddTab] = useState('manual') // 'manual' | 'excel'
  const [editingId, setEditingId] = useState(null)
  const [original, setOriginal] = useState(EMPTY_FORM)
  const [draft, setDraft] = useState(EMPTY_FORM)
  const [detail, setDetail] = useState(null)
  const [resetDraft, setResetDraft] = useState({ new_password: '', confirm_password: '' })
  // Import Excel
  const [importFile, setImportFile] = useState(null)
  const [importPreview, setImportPreview] = useState(null)
  const [importError, setImportError] = useState('')
  const [importErrors, setImportErrors] = useState([])
  const [importNotice, setImportNotice] = useState('')
  const [previewing, setPreviewing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importConfirmed, setImportConfirmed] = useState(false)
  const fileInputRef = useRef(null)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const data = await getKaprodiStudents()
      setStudents(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(apiMessage(err, 'Gagal memuat data mahasiswa.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return students
    return students.filter((s) => String(s.full_name || '').toLowerCase().includes(q) || String(s.student_number || '').toLowerCase().includes(q))
  }, [students, search])

  function clearMessages() { setError(''); setNotice(''); setModalError('') }
  function resetImportState() {
    setImportFile(null)
    setImportPreview(null)
    setImportError('')
    setImportErrors([])
    setImportNotice('')
    setImportConfirmed(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }
  function openAdd() { clearMessages(); resetImportState(); setOriginal(EMPTY_FORM); setDraft(EMPTY_FORM); setEditingId(null); setAddTab('manual'); setMode('add') }
  function openEdit(row) { clearMessages(); resetImportState(); const form = normalizeForm(row); setOriginal(form); setDraft(form); setEditingId(row.id); setMode('edit') }
  function openResetPassword(row) { clearMessages(); resetImportState(); setEditingId(row.id); setResetDraft({ new_password: '', confirm_password: '' }); setMode('reset-password') }
  function cancelEdit() { setDraft(original); setError(''); setModalError(''); setMode(null); setEditingId(null); setOriginal(EMPTY_FORM); setResetDraft({ new_password: '', confirm_password: '' }); resetImportState() }
  function close() { setMode(null); setEditingId(null); setOriginal(EMPTY_FORM); setDraft(EMPTY_FORM); setDetail(null); setResetDraft({ new_password: '', confirm_password: '' }); clearMessages(); resetImportState() }
  function change(name, value) { setDraft((prev) => ({ ...prev, [name]: value })); if (modalError) setModalError('') }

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
      const blob = await getKaprodiStudentImportTemplate()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'template-import-mahasiswa.xlsx'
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
      const data = await previewKaprodiStudentImport(importFile)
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
      const result = await importKaprodiStudents(importFile)
      await load()
      close()
      setNotice(result?.message || `${result?.imported ?? 0} data mahasiswa berhasil diimpor.`)
    } catch (err) {
      const info = importErrorInfo(err, 'Gagal menyimpan hasil import data mahasiswa.')
      setImportError(info.message)
      setImportErrors(info.errors)
      // Jika server menolak (mis. data berubah/ tidak valid), reset konfirmasi.
      setImportConfirmed(false)
    } finally {
      setImporting(false)
    }
  }

  async function openDetail(row) {
    clearMessages(); setMode('detail')
    try {
      const full = await getKaprodiStudent(row.id)
      setDetail(full ?? row)
    } catch (err) {
      setDetail(row)
      setError(apiMessage(err, 'Gagal memuat detail mahasiswa.'))
    }
  }

  async function save(e) {
    e.preventDefault()
    if (saving) return
    const isEdit = mode === 'edit'
    const payload = {
      full_name: draft.full_name.trim(),
      student_number: draft.student_number.trim(),
      faculty: draft.faculty.trim(),
      study_program: draft.study_program.trim(),
      cohort_year: draft.cohort_year === '' ? null : Number(draft.cohort_year),
      date_of_birth: draft.date_of_birth || null,
      email: draft.email.trim(),
    }
    if (!payload.full_name || !payload.student_number || !payload.faculty || !payload.study_program || payload.cohort_year === null || !payload.email) { setModalError('Nama lengkap, NIM, fakultas, program studi, angkatan, dan email wajib diisi.'); return }
    if (payload.cohort_year !== null && (!Number.isInteger(payload.cohort_year) || payload.cohort_year < 1)) { setModalError('Angkatan harus bilangan bulat valid.'); return }
    if (!isEdit) {
      if (!payload.date_of_birth) { setModalError('Tanggal lahir wajib diisi karena kata sandi awal dibuat otomatis dari tanggal lahir.'); return }
    }
    setSaving(true); clearMessages()
    try {
      if (isEdit && editingId) await updateKaprodiStudent(editingId, payload)
      else await createKaprodiStudent(payload)
      await load(); close(); setNotice(isEdit ? 'Perubahan mahasiswa berhasil disimpan.' : 'Mahasiswa berhasil ditambahkan.')
    } catch (err) { setModalError(apiMessage(err, 'Gagal menyimpan data mahasiswa.')) } finally { setSaving(false) }
  }

  async function resetPassword(e) {
    e.preventDefault(); if (saving || !editingId) return
    if (!resetDraft.new_password) { setModalError('Kata sandi baru wajib diisi.'); return }
    if (resetDraft.new_password.length < 8) { setModalError('Kata sandi baru minimal 8 karakter.'); return }
    if (resetDraft.new_password !== resetDraft.confirm_password) { setModalError('Konfirmasi kata sandi harus sama.'); return }
    setSaving(true); clearMessages()
    try { await resetKaprodiStudentPassword(editingId, resetDraft); close(); setNotice('Kata sandi awal mahasiswa berhasil diatur ulang. Mahasiswa diminta mengganti kata sandi saat login.') } catch (err) { setModalError(apiMessage(err, 'Gagal mengatur ulang kata sandi.')) } finally { setSaving(false) }
  }

  return (
    <div className="min-w-0 space-y-6 overflow-x-hidden">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Data Mahasiswa</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">Kelola identitas mahasiswa, prodi, fakultas, angkatan, dan relasi akun tanpa menghapus riwayat akademik.</p>
        </div>
        <button type="button" onClick={openAdd} className="inline-flex items-center justify-center rounded-xl bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800">Tambah Mahasiswa</button>
      </header>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{error}</div> : null}
      {notice ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-700" role="status">{notice}</div> : null}

      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="border-b border-brand-100 px-5 py-4 sm:px-6">
          <label className="block">
            <span className="sr-only">Cari nama atau NIM</span>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama atau NIM..." className="w-full rounded-xl border border-brand-200 bg-[#FCFAF6] px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100" />
          </label>
        </div>
        <div className="overflow-x-auto px-5 py-5 sm:px-6">
          {loading ? <p className="rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Memuat data mahasiswa...</p>
            : filtered.length === 0 ? <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Belum ada data mahasiswa yang cocok.</p>
              : (
                <table className="min-w-[1100px] w-full border-collapse text-left text-sm">
                  <thead><tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500"><th className="px-3 py-3">No</th><th className="px-3 py-3">Nama Lengkap</th><th className="px-3 py-3">NIM</th><th className="px-3 py-3">Fakultas</th><th className="px-3 py-3">Program Studi</th><th className="px-3 py-3">Angkatan</th><th className="px-3 py-3">Aksi</th></tr></thead>
                  <tbody className="divide-y divide-brand-100">
                    {filtered.map((row, idx) => (
                      <tr key={row.id} className="align-top">
                        <td className="px-3 py-4 text-brand-500">{idx + 1}</td>
                        <td className="px-3 py-4"><div className="flex min-w-[180px] items-center gap-3"><StudentPhoto studentId={row.id} photoUrl={row.profile_photo_url} name={row.full_name} size="sm" /><span className="font-medium text-brand-900">{valueOrFallback(row.full_name)}</span></div></td>
                        <td className="px-3 py-4 text-brand-700">{valueOrFallback(row.student_number)}</td>
                        <td className="px-3 py-4 text-brand-700">{valueOrFallback(row.faculty)}</td>
                        <td className="px-3 py-4 text-brand-700">{valueOrFallback(row.study_program)}</td>
                        <td className="px-3 py-4 text-brand-700">{valueOrFallback(row.cohort_year)}</td>
                        <td className="px-3 py-4"><div className="flex flex-wrap gap-2"><button type="button" onClick={() => openDetail(row)} className="rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50">Detail</button><button type="button" onClick={() => openEdit(row)} className="rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-50">Edit</button><button type="button" onClick={() => openResetPassword(row)} className="rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-50">Reset Password</button></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
        </div>
      </section>

      {mode === 'reset-password' ? (
        <ModalShell title="Reset Password Mahasiswa" description="Tetapkan kata sandi baru. Kata sandi lama tidak ditampilkan." onClose={cancelEdit}>
          <form onSubmit={resetPassword} className="space-y-4">{modalError ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert" aria-live="assertive">{modalError}</div> : null}<div className="grid gap-4 sm:grid-cols-2"><label className="block min-w-0"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Kata sandi baru *</span><PasswordInput id="reset_new_password" name="new_password" value={resetDraft.new_password} onChange={(e) => setResetDraft((p) => ({ ...p, new_password: e.target.value }))} autoComplete="new-password" required disabled={saving} className="mt-2" inputClassName="w-full rounded-lg border border-brand-200 bg-white px-4 py-3 pr-12 text-sm text-brand-900" /></label><label className="block min-w-0"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Konfirmasi kata sandi *</span><PasswordInput id="reset_confirm_password" name="confirm_password" value={resetDraft.confirm_password} onChange={(e) => setResetDraft((p) => ({ ...p, confirm_password: e.target.value }))} autoComplete="new-password" required disabled={saving} className="mt-2" inputClassName="w-full rounded-lg border border-brand-200 bg-white px-4 py-3 pr-12 text-sm text-brand-900" /></label></div><p className="text-xs leading-5 text-brand-500">Minimal 8 karakter. `must_change_password` aktif; password lama tidak diperlukan.</p><div className="flex justify-end gap-2"><button type="button" onClick={cancelEdit} disabled={saving} className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-700">Batalkan perubahan</button><button type="submit" disabled={saving} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving ? 'Menyimpan...' : 'Simpan perubahan'}</button></div></form>
        </ModalShell>
      ) : null}

      {mode === 'detail' ? (
        <ModalShell title="Detail Mahasiswa" description="Informasi identitas mahasiswa yang tercatat di sistem." onClose={close}>
          <div className="mb-5 flex items-center gap-4 rounded-xl border border-brand-100 bg-[#FCFAF6] p-4"><StudentPhoto studentId={detail?.id} photoUrl={detail?.profile_photo_url} name={detail?.full_name} size="lg" /><div className="min-w-0"><p className="truncate font-serif text-lg font-semibold text-brand-900">{valueOrFallback(detail?.full_name)}</p><p className="mt-1 truncate text-sm text-brand-500">{valueOrFallback(detail?.student_number)}</p></div></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <DetailField label="Nama Lengkap" value={detail?.full_name} />
            <DetailField label="NIM" value={detail?.student_number} />
            <DetailField label="Fakultas" value={detail?.faculty} />
            <DetailField label="Program Studi" value={detail?.study_program} />
            <DetailField label="Angkatan" value={detail?.cohort_year} />
            <DetailField label="Tanggal Lahir" value={formatDate(detail?.date_of_birth)} />
            <DetailField label="Email" value={detail?.email || detail?.user?.email} />
            <DetailField label="Status Pengajuan" value={detail?.submission_status} />
            <DetailField label="Judul Pengajuan" value={detail?.submission_title} />
            <DetailField label="Pembimbing 1" value={detail?.supervisor_1?.full_name} />
            <DetailField label="Pembimbing 2" value={detail?.supervisor_2?.full_name} />
          </div>
        </ModalShell>
      ) : null}

      {mode === 'add' ? (
        <ModalShell title="Tambah Mahasiswa" description="Pilih Tambah Manual atau Import Excel. Data mahasiswa + akun login disimpan melalui mekanisme aman Thesora." onClose={cancelEdit}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-brand-100 bg-[#FCFAF6] p-1 sm:grid-cols-2" role="tablist" aria-label="Metode tambah mahasiswa">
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

            {addTab === 'manual' ? (
          <form onSubmit={save} className="space-y-4">
            {modalError ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert" aria-live="assertive">{modalError}</div> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama lengkap" name="full_name" value={draft.full_name} onChange={change} required />
              <Field label="NIM" name="student_number" value={draft.student_number} onChange={change} required />
              <Field label="Fakultas" name="faculty" value={draft.faculty} onChange={change} required />
              <Field label="Program studi" name="study_program" value={draft.study_program} onChange={change} required />
              <Field label="Angkatan" name="cohort_year" type="number" value={draft.cohort_year} onChange={change} required />
              <Field label="Tanggal lahir" name="date_of_birth" type="date" value={draft.date_of_birth} onChange={change} required={mode === 'add'} />
              <div className="sm:col-span-2"><Field label="Email" name="email" type="email" value={draft.email} onChange={change} required placeholder="Email akun mahasiswa" /></div>
            </div>
            {mode === 'add' ? (
              <p className="rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3 text-xs leading-5 text-brand-500">
                Kata sandi awal dibuat otomatis berdasarkan tanggal lahir mahasiswa. Anjuran: mahasiswa mengganti kata sandi melalui Profil Mahasiswa.
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-end gap-2"><button type="button" onClick={cancelEdit} disabled={saving} className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Batalkan perubahan</button><button type="submit" disabled={saving} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{saving ? 'Menyimpan...' : 'Simpan perubahan'}</button></div>
          </form>
            ) : (
          <div className="max-h-[62vh] space-y-4 overflow-y-auto pr-1">
            <div className="rounded-xl border border-brand-100 bg-[#FCFAF6] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-brand-900">1. Siapkan file Excel</p>
                  <p className="mt-1 text-xs leading-5 text-brand-500">Gunakan template resmi agar nama kolom sesuai. Kolom NIM berformat teks. Maksimal 5 MB dan 1000 baris data. Hanya file .xlsx.</p>
                </div>
                <button type="button" onClick={downloadTemplate} className="rounded-lg border border-brand-200 bg-white px-3 py-2 text-xs font-semibold text-brand-800 hover:bg-brand-50">Download Template</button>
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
                  <p className="text-sm font-semibold text-brand-900">2. Preview Data</p>
                  <span className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">Total: {importPreview.total_rows}</span>
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Valid: {importPreview.valid_rows}</span>
                  <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${importPreview.invalid_rows ? 'border-red-200 bg-red-50 text-red-700' : 'border-brand-200 bg-brand-50 text-brand-600'}`}>Bermasalah: {importPreview.invalid_rows}</span>
                </div>
                <div className="max-h-72 overflow-auto rounded-xl border border-brand-100">
                  <table className="w-full min-w-[1000px] border-collapse text-left text-xs">
                    <thead className="sticky top-0 bg-[#F7F2EA] text-[10px] uppercase tracking-[0.1em] text-brand-500">
                      <tr>
                        <th className="px-3 py-2">Baris</th>
                        <th className="px-3 py-2">Nama Lengkap</th>
                        <th className="px-3 py-2">NIM</th>
                        <th className="px-3 py-2">Fakultas</th>
                        <th className="px-3 py-2">Program Studi</th>
                        <th className="px-3 py-2">Angkatan</th>
                        <th className="px-3 py-2">Tanggal Lahir</th>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-100">
                      {importPreview.rows.map((row) => (
                        <tr key={row.row} className={row.errors?.length ? 'bg-red-50/70' : ''}>
                          <td className="px-3 py-2 text-brand-500">{row.row}</td>
                          <td className="px-3 py-2 font-medium text-brand-900">{valueOrFallback(row.full_name)}</td>
                          <td className="px-3 py-2 text-brand-900">{valueOrFallback(row.student_number)}</td>
                          <td className="px-3 py-2 text-brand-700">{valueOrFallback(row.faculty)}</td>
                          <td className="px-3 py-2 text-brand-700">{valueOrFallback(row.study_program)}</td>
                          <td className="px-3 py-2 text-brand-700">{row.cohort_year ?? ''}</td>
                          <td className="px-3 py-2 text-brand-700">{valueOrFallback(row.date_of_birth)}</td>
                          <td className="px-3 py-2 text-brand-700">{valueOrFallback(row.email)}</td>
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
                      <span>Saya sudah memeriksa pratinjau dan yakin menyimpan {importPreview.valid_rows} data mahasiswa + akun login ke database.</span>
                    </label>
                    <p className="mt-2 text-xs leading-5 text-emerald-800">Kata sandi awal dibuat otomatis berdasarkan tanggal lahir mahasiswa. Kata sandi tidak ditampilkan. Mahasiswa login dengan NIM + kata sandi awal; anjuran ganti kata sandi melalui Profil Mahasiswa.</p>
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <button type="button" onClick={cancelEdit} disabled={importing} className="rounded-lg border border-brand-200 bg-white px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Batal</button>
                      <button type="button" onClick={runImport} disabled={!importConfirmed || importing} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{importing ? 'Menyimpan...' : `Import ${importPreview.valid_rows} Data`}</button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {!importPreview || importPreview.invalid_rows > 0 ? (
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={cancelEdit} disabled={importing} className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Batal</button>
              </div>
            ) : null}
          </div>
            )}
          </div>
        </ModalShell>
      ) : null}

      {mode === 'edit' ? (
        <ModalShell title="Edit Mahasiswa" description="Isi identitas mahasiswa. Relasi akun dikelola backend; riwayat akademik tidak dihapus." onClose={cancelEdit}>
          <form onSubmit={save} className="space-y-4">
            {modalError ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert" aria-live="assertive">{modalError}</div> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama lengkap" name="full_name" value={draft.full_name} onChange={change} required />
              <Field label="NIM" name="student_number" value={draft.student_number} onChange={change} required />
              <Field label="Fakultas" name="faculty" value={draft.faculty} onChange={change} required />
              <Field label="Program studi" name="study_program" value={draft.study_program} onChange={change} required />
              <Field label="Angkatan" name="cohort_year" type="number" value={draft.cohort_year} onChange={change} required />
              <Field label="Tanggal lahir" name="date_of_birth" type="date" value={draft.date_of_birth} onChange={change} required={mode === 'add'} />
              <div className="sm:col-span-2"><Field label="Email" name="email" type="email" value={draft.email} onChange={change} required placeholder="Email akun mahasiswa" /></div>
            </div>
            {mode === 'add' ? (
              <p className="rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3 text-xs leading-5 text-brand-500">
                Kata sandi awal dibuat otomatis berdasarkan tanggal lahir mahasiswa. Anjuran: mahasiswa mengganti kata sandi melalui Profil Mahasiswa.
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-end gap-2"><button type="button" onClick={cancelEdit} disabled={saving} className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Batalkan perubahan</button><button type="submit" disabled={saving} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{saving ? 'Menyimpan...' : 'Simpan perubahan'}</button></div>
          </form>
        </ModalShell>
      ) : null}
    </div>
  )
}
