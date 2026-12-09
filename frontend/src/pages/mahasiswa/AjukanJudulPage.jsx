import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createSubmission, getMySubmissions } from '../../services/thesisSubmissionService.js'

const INITIAL_FORM = {
  title: '',
  research_background: '',
  research_problem: '',
}

const ACTIVE_STATUSES = ['menunggu_peninjauan', 'ditetapkan']

function trimPayload(form) {
  return Object.fromEntries(Object.entries(form).map(([key, value]) => [key, String(value || '').trim()]))
}
function validateForm(form) {
  const errors = {}
  const data = trimPayload(form)
  if (!data.title) errors.title = 'Judul tugas akhir wajib diisi.'
  else if (data.title.length > 255) errors.title = 'Judul maksimal 255 karakter.'
  if (!data.research_background) errors.research_background = 'Latar belakang wajib diisi.'
  if (!data.research_problem) errors.research_problem = 'Rumusan masalah wajib diisi.'
  return errors
}
function apiMessage(error, fallback = 'Pengajuan gagal dikirim. Silakan coba lagi.') {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail)) {
    const first = detail[0]
    if (typeof first?.msg === 'string' && first.msg.trim()) return first.msg.replace(/^Value error,\s*/i, '')
    return 'Periksa kembali data pengajuan.'
  }
  return fallback
}
function FieldError({ id, message }) {
  return message ? <p id={id} className="mt-2 text-xs leading-5 text-red-700">{message}</p> : null
}
function FieldNumber({ children }) {
  return <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#F3EBDD] text-[11px] font-semibold text-brand-700" aria-hidden="true">{children}</span>
}

export default function AjukanJudulPage() {
  const navigate = useNavigate()
  const [form, setForm] = useState(INITIAL_FORM)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submissions, setSubmissions] = useState([])
  const submittingRef = useRef(false)

  useEffect(() => {
    let active = true
    async function loadSubmissions() {
      try {
        const data = await getMySubmissions()
        if (!active) return
        setSubmissions(Array.isArray(data) ? data : [])
      } catch {
        // Backend tetap memeriksa pengajuan aktif saat pengiriman.
      }
    }
    loadSubmissions()
    return () => { active = false }
  }, [])

  function updateField(name, value) {
    setForm((current) => ({ ...current, [name]: value }))
    setFieldErrors((current) => ({ ...current, [name]: '' }))
    setFormError('')
    setSuccessMessage('')
  }
  async function refreshSubmissions() {
    const data = await getMySubmissions()
    setSubmissions(Array.isArray(data) ? data : [])
  }
  async function handleSubmit(event) {
    event.preventDefault()
    if (submittingRef.current) return

    setFormError('')
    setSuccessMessage('')
    const errors = validateForm(form)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    submittingRef.current = true
    setIsSubmitting(true)
    setFieldErrors({})
    try {
      try {
        await createSubmission(trimPayload(form))
      } catch (error) {
        setFormError(apiMessage(error)) // form tidak dikosongkan saat gagal
        if (error?.response?.status === 409) {
          try { await refreshSubmissions() } catch { /* pertahankan data lokal jika refresh gagal */ }
        }
        return
      }

      try { await refreshSubmissions() } catch { /* pengajuan sudah tersimpan; backend mengonfirmasi sukses */ }
      setForm(INITIAL_FORM)
      setSuccessMessage('Pengajuan berhasil dikirim.')
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  const hasActiveSubmission = submissions.some((submission) => ACTIVE_STATUSES.includes(submission.status))
  const inputsDisabled = isSubmitting || hasActiveSubmission

  return (
    <div className="min-w-0 space-y-6 overflow-x-hidden">
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Pengajuan Judul</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-brand-600">Lengkapi informasi judul tugas akhir yang ingin kamu ajukan.</p>
      </header>

      <section className="min-w-0 w-full rounded-2xl border border-brand-100 bg-white shadow-soft" aria-labelledby="formulir-pengajuan-judul">
          <div className="border-b border-brand-100 px-5 py-5 sm:px-6">
            <h2 id="formulir-pengajuan-judul" className="font-serif text-lg font-semibold text-brand-900">Formulir Pengajuan</h2>
          </div>

          <div className="p-5 sm:p-6">
            {hasActiveSubmission ? (
              <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800" role="status">
                Kamu sudah memiliki pengajuan aktif. Tunggu hasil pemeriksaan Kaprodi.
              </div>
            ) : null}
            {formError ? <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{formError}</div> : null}
            {successMessage ? <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-700" role="status">{successMessage}</div> : null}

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div className="rounded-2xl border border-brand-100 bg-[#FCFAF6] p-4 sm:p-5">
                <div className="mb-3 flex items-start gap-3">
                  <FieldNumber>01</FieldNumber>
                  <div className="min-w-0 flex-1">
                    <label htmlFor="title" className="block text-sm font-semibold text-brand-900">Judul Tugas Akhir <span className="text-red-600" aria-hidden="true">*</span></label>
                    <p id="title-help" className="mt-1 text-xs leading-5 text-brand-500">Gunakan judul yang jelas dan menggambarkan fokus penelitian.</p>
                  </div>
                </div>
                <input
                  id="title"
                  name="title"
                  type="text"
                  value={form.title}
                  onChange={(e) => updateField('title', e.target.value)}
                  placeholder="Tuliskan judul tugas akhir yang ingin diajukan"
                  required
                  maxLength={255}
                  disabled={inputsDisabled}
                  aria-invalid={Boolean(fieldErrors.title)}
                  aria-describedby={`title-help${fieldErrors.title ? ' title-error' : ''}`}
                  className="w-full rounded-xl border border-brand-200 bg-white px-3.5 py-3 text-sm text-brand-900 placeholder:text-brand-400 focus:border-brand-500 disabled:cursor-not-allowed disabled:bg-brand-50 disabled:opacity-70"
                />
                <FieldError id="title-error" message={fieldErrors.title} />
              </div>

              <div className="rounded-2xl border border-brand-100 bg-[#FCFAF6] p-4 sm:p-5">
                <div className="mb-3 flex items-start gap-3">
                  <FieldNumber>02</FieldNumber>
                  <div className="min-w-0 flex-1">
                    <label htmlFor="research_background" className="block text-sm font-semibold text-brand-900">Latar Belakang <span className="text-red-600" aria-hidden="true">*</span></label>
                    <p id="research_background-help" className="mt-1 text-xs leading-5 text-brand-500">Jelaskan konteks, kondisi, dan alasan pemilihan topik.</p>
                  </div>
                </div>
                <textarea
                  id="research_background"
                  name="research_background"
                  value={form.research_background}
                  onChange={(e) => updateField('research_background', e.target.value)}
                  placeholder="Jelaskan alasan pemilihan topik, kondisi yang melatarbelakangi penelitian, serta masalah yang ingin dikaji."
                  required
                  disabled={inputsDisabled}
                  rows={7}
                  aria-invalid={Boolean(fieldErrors.research_background)}
                  aria-describedby={`research_background-help${fieldErrors.research_background ? ' research_background-error' : ''}`}
                  className="w-full resize-y rounded-xl border border-brand-200 bg-white px-3.5 py-3 text-sm leading-6 text-brand-900 placeholder:text-brand-400 focus:border-brand-500 disabled:cursor-not-allowed disabled:bg-brand-50 disabled:opacity-70"
                />
                <div className="mt-2 flex items-start justify-between gap-3">
                  <FieldError id="research_background-error" message={fieldErrors.research_background} />
                  <p className="ml-auto shrink-0 text-[11px] text-brand-400">{form.research_background.length} karakter</p>
                </div>
              </div>

              <div className="rounded-2xl border border-brand-100 bg-[#FCFAF6] p-4 sm:p-5">
                <div className="mb-3 flex items-start gap-3">
                  <FieldNumber>03</FieldNumber>
                  <div className="min-w-0 flex-1">
                    <label htmlFor="research_problem" className="block text-sm font-semibold text-brand-900">Rumusan Masalah <span className="text-red-600" aria-hidden="true">*</span></label>
                    <p id="research_problem-help" className="mt-1 text-xs leading-5 text-brand-500">Rumusan masalah harus sesuai dengan latar belakang dan judul penelitian.</p>
                  </div>
                </div>
                <textarea
                  id="research_problem"
                  name="research_problem"
                  value={form.research_problem}
                  onChange={(e) => updateField('research_problem', e.target.value)}
                  placeholder="Tuliskan pertanyaan atau permasalahan utama yang ingin dijawab melalui penelitian."
                  required
                  disabled={inputsDisabled}
                  rows={6}
                  aria-invalid={Boolean(fieldErrors.research_problem)}
                  aria-describedby={`research_problem-help${fieldErrors.research_problem ? ' research_problem-error' : ''}`}
                  className="w-full resize-y rounded-xl border border-brand-200 bg-white px-3.5 py-3 text-sm leading-6 text-brand-900 placeholder:text-brand-400 focus:border-brand-500 disabled:cursor-not-allowed disabled:bg-brand-50 disabled:opacity-70"
                />
                <FieldError id="research_problem-error" message={fieldErrors.research_problem} />
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-brand-100 pt-5 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => navigate('/mahasiswa')} disabled={isSubmitting} className="inline-flex items-center justify-center rounded-xl border border-brand-200 bg-white px-4 py-3 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50">
                  Kembali
                </button>
                <button type="submit" disabled={inputsDisabled} className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-900 px-5 py-3 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">
                  {isSubmitting ? <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true"></span> : null}
                  {isSubmitting ? 'Mengirim...' : 'Kirim Pengajuan'}
                </button>
              </div>
        </form>
      </div>
    </section>
    </div>
  )
}
