import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext.jsx'
import MainLayout from '../layouts/MainLayout.jsx'
import DashboardLayout from '../layouts/DashboardLayout.jsx'
import LandingPage from '../pages/LandingPage.jsx'
import TentangPage from '../pages/TentangPage.jsx'
import FiturPage from '../pages/FiturPage.jsx'
import PanduanPage from '../pages/PanduanPage.jsx'
import KontakPage from '../pages/KontakPage.jsx'
import LoginPage from '../pages/auth/LoginPage.jsx'
import ChangePasswordPage from '../pages/auth/ChangePasswordPage.jsx'
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage.jsx'
import MahasiswaHomePage from '../pages/mahasiswa/MahasiswaHomePage.jsx'
import AjukanJudulPage from '../pages/mahasiswa/AjukanJudulPage.jsx'
import TugasAkhirPage from '../pages/mahasiswa/TugasAkhirPage.jsx'
import DosenPembimbingPage from '../pages/mahasiswa/DosenPembimbingPage.jsx'
import ProfilMahasiswaPage from '../pages/mahasiswa/ProfilMahasiswaPage.jsx'
import ProgresBimbinganPage from '../pages/mahasiswa/ProgresBimbinganPage.jsx'
import KaprodiHomePage from '../pages/kaprodi/KaprodiHomePage.jsx'
import DataMahasiswaPage from '../pages/kaprodi/DataMahasiswaPage.jsx'
import DataDosenPage from '../pages/kaprodi/DataDosenPage.jsx'
import PeninjauanPengajuanPage from '../pages/kaprodi/PeninjauanPengajuanPage.jsx'
import PenetapanDosenPembimbingPage from '../pages/kaprodi/PenetapanDosenPembimbingPage.jsx'
import MonitoringSimulasiPage from '../pages/kaprodi/MonitoringSimulasiPage.jsx'
import PemberitahuanKaprodiPage from '../pages/kaprodi/PemberitahuanKaprodiPage.jsx'
import ProfilKaprodiPage from '../pages/kaprodi/ProfilKaprodiPage.jsx'
import PemberitahuanMahasiswaPage from '../pages/mahasiswa/PemberitahuanMahasiswaPage.jsx'
import DashboardPlaceholderPage from '../pages/dashboard/DashboardPlaceholderPage.jsx'
import NotFoundPage from '../pages/NotFoundPage.jsx'
import { BellIcon, BookIcon, CapIcon, DocIcon, HomeIcon, UsersIcon } from '../components/common/icons.jsx'

function ProtectedRoute({ allowedRole, children }) {
  const { isAuthenticated, user, isInitializing } = useAuth()

  if (isInitializing) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <p className="text-sm text-brand-600">Memulihkan sesi...</p>
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace state={{ message: 'Silakan login terlebih dahulu.' }} />
  }

  if (allowedRole && user.role !== allowedRole) {
    return <Navigate to="/login" replace state={{ message: 'Akses ditolak untuk peran ini.' }} />
  }

  return children
}

const mahasiswaItems = [
  { to: '/mahasiswa', label: 'Dashboard', icon: HomeIcon, end: true },
  { to: '/mahasiswa/ajukan-judul', label: 'Pengajuan Judul', icon: DocIcon },
  { to: '/mahasiswa/tugas-akhir', label: 'Tugas Akhir', icon: BookIcon },
  { to: '/mahasiswa/pembimbing', label: 'Dosen Pembimbing', icon: UsersIcon },
]

const kaprodiItems = [
  { to: '/kaprodi', label: 'Dashboard', icon: HomeIcon, end: true },
  { to: '/kaprodi/mahasiswa', label: 'Data Mahasiswa', icon: UsersIcon },
  { to: '/kaprodi/dosen', label: 'Data Dosen', icon: CapIcon },
  { to: '/kaprodi/pengajuan', label: 'Peninjauan Pengajuan', icon: DocIcon },
  { to: '/kaprodi/penetapan-pembimbing', label: 'Monitoring Pembimbing', icon: UsersIcon },
  { to: '/kaprodi/monitoring', label: 'Monitoring Simulasi', icon: BookIcon },
  { to: '/kaprodi/pemberitahuan', label: 'Pemberitahuan', icon: BellIcon },
]

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/tentang" element={<TentangPage />} />
      <Route path="/fitur" element={<FiturPage />} />
      <Route path="/panduan" element={<PanduanPage />} />
      <Route path="/kontak" element={<KontakPage />} />

      <Route element={<MainLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route
        path="/kaprodi"
        element={(
          <ProtectedRoute allowedRole="kaprodi">
            <DashboardLayout
              sidebarItems={kaprodiItems}
              eyebrow="Portal Kaprodi"
              title="Dashboard Kaprodi"
              subtitle="Ringkasan pengajuan tugas akhir mahasiswa."
              profileTo="/kaprodi/profil"
            />
          </ProtectedRoute>
        )}
      >
        <Route index element={<KaprodiHomePage />} />
        <Route path="mahasiswa" element={<DataMahasiswaPage />} />
        <Route path="dosen" element={<DataDosenPage />} />
        <Route path="pengajuan" element={<PeninjauanPengajuanPage />} />
        <Route path="penetapan-pembimbing" element={<PenetapanDosenPembimbingPage />} />
        <Route path="monitoring" element={<MonitoringSimulasiPage />} />
        <Route path="pemberitahuan" element={<PemberitahuanKaprodiPage />} />
        <Route path="profil" element={<ProfilKaprodiPage />} />
        <Route path="pengaturan" element={<Navigate to="/kaprodi/profil" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route
        path="/mahasiswa"
        element={(
          <ProtectedRoute allowedRole="mahasiswa">
            <DashboardLayout
              sidebarItems={mahasiswaItems}
              eyebrow="Portal Mahasiswa"
              title="Dashboard"
              subtitle="Selamat datang kembali! Pantau perjalanan akademikmu melalui Thesora."
              profileTo="/mahasiswa/profil"
            />
          </ProtectedRoute>
        )}
      >
        <Route index element={<MahasiswaHomePage />} />
        <Route path="ajukan-judul" element={<AjukanJudulPage />} />
        <Route path="tugas-akhir" element={<TugasAkhirPage />} />
        <Route path="pembimbing" element={<DosenPembimbingPage />} />
        <Route path="progres" element={<ProgresBimbinganPage />} />
        <Route path="pemberitahuan" element={<PemberitahuanMahasiswaPage />} />
        <Route path="profil" element={<ProfilMahasiswaPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

