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
import MahasiswaHomePage from '../pages/mahasiswa/MahasiswaHomePage.jsx'
import AjukanJudulPage from '../pages/mahasiswa/AjukanJudulPage.jsx'
import TugasAkhirPage from '../pages/mahasiswa/TugasAkhirPage.jsx'
import KaprodiHomePage from '../pages/kaprodi/KaprodiHomePage.jsx'
import DashboardPlaceholderPage from '../pages/dashboard/DashboardPlaceholderPage.jsx'
import NotFoundPage from '../pages/NotFoundPage.jsx'
import { BookIcon, ChartIcon, DocIcon, HomeIcon, UserIcon, UsersIcon } from '../components/common/icons.jsx'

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

  if (user.mustChangePassword) {
    return <Navigate to="/change-password" replace />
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
  { to: '/mahasiswa/progres', label: 'Progres Bimbingan', icon: ChartIcon },
  { to: '/mahasiswa/profil', label: 'Profil Mahasiswa', icon: UserIcon },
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
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route
          path="/kaprodi"
          element={(
            <ProtectedRoute allowedRole="kaprodi">
              <KaprodiHomePage />
            </ProtectedRoute>
          )}
        />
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
            />
          </ProtectedRoute>
        )}
      >
        <Route index element={<MahasiswaHomePage />} />
        <Route path="ajukan-judul" element={<AjukanJudulPage />} />
        <Route path="tugas-akhir" element={<TugasAkhirPage />} />
        <Route path="pembimbing" element={<DashboardPlaceholderPage title="Dosen Pembimbing" description="Informasi dosen pembimbing belum dapat ditampilkan karena endpoint data pembimbing untuk mahasiswa belum tersedia." />} />
        <Route path="progres" element={<DashboardPlaceholderPage title="Progres Bimbingan" description="Fitur progres bimbingan belum tersedia. Belum ada sumber data progres yang dapat ditampilkan secara valid." />} />
        <Route path="profil" element={<DashboardPlaceholderPage title="Profil Mahasiswa" description="Halaman ubah profil belum tersedia sebagai halaman khusus. Data identitas dasar saat ini ditampilkan pada dashboard." />} />
      </Route>
    </Routes>
  )
}
