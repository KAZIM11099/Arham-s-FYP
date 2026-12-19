import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import Loader from './components/Loader'
import ToastStack from './components/ToastStack'
import Layout from './components/Layout'
import AdminLayout from './components/AdminLayout'
import AdminRoute from './components/AdminRoute'
import ProtectedRoute from './components/ProtectedRoute'
import PublicOnlyRoute from './components/PublicOnlyRoute'
import Complaints from './pages/Complaints'
import Dashboard from './pages/Dashboard'
import History from './pages/History'
import Login from './pages/Login'
import NotFound from './pages/NotFound'
import Profile from './pages/Profile'
import PublicProfile from './pages/PublicProfile'
import Register from './pages/Register'
import SendPayment from './pages/SendPayment'
import TransactionDetails from './pages/TransactionDetails'
import Wallet from './pages/Wallet'
import './styles/tokens.css'
import './styles/base.css'
import './styles/animations.css'
import './styles/layout.css'
import './styles/pages.css'
import './styles/admin.css'
import './styles/components/intro-loader.css'
import './styles/components/loader.css'
import './styles/components/skeleton.css'
import './styles/components/theme-toggle.css'
import './styles/admin-shell.css'
import './styles/pages/auth.css'
import './styles/pages/transactions.css'
import './styles/pages/account.css'
import './styles/forms.css'
import './styles/components.css'
import './styles/admin-pages.css'

const Trust = lazy(() => import('./pages/Trust'))
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview'))
const AdminTransactions = lazy(() => import('./pages/admin/AdminTransactions'))
const AdminTransactionDetail = lazy(() => import('./pages/admin/AdminTransactionDetail'))
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'))
const AdminUserDetail = lazy(() => import('./pages/admin/AdminUserDetail'))
const AdminComplaints = lazy(() => import('./pages/admin/AdminComplaints'))
const AdminReviews = lazy(() => import('./pages/admin/AdminReviews'))
const AdminFraudEngine = lazy(() => import('./pages/admin/AdminFraudEngine'))
const AdminModel = lazy(() => import('./pages/admin/AdminModel'))

function AdminPage({ children }) {
  return <Suspense fallback={<Loader label="Loading admin page…" />}>{children}</Suspense>
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route element={<AdminRoute />}>
              <Route element={<AdminLayout />}>
                <Route path="/admin" element={<AdminPage><AdminOverview /></AdminPage>} />
                <Route path="/admin/flagged" element={<AdminPage><AdminTransactions key="flagged" flagged /></AdminPage>} />
                <Route path="/admin/transactions" element={<AdminPage><AdminTransactions key="all-transactions" /></AdminPage>} />
                <Route path="/admin/transactions/:id" element={<AdminPage><AdminTransactionDetail /></AdminPage>} />
                <Route path="/admin/users" element={<AdminPage><AdminUsers /></AdminPage>} />
                <Route path="/admin/users/:id" element={<AdminPage><AdminUserDetail /></AdminPage>} />
                <Route path="/admin/complaints" element={<AdminPage><AdminComplaints /></AdminPage>} />
                <Route path="/admin/reviews" element={<AdminPage><AdminReviews /></AdminPage>} />
                <Route path="/admin/fraud" element={<AdminPage><AdminFraudEngine /></AdminPage>} />
                <Route path="/admin/model" element={<AdminPage><AdminModel /></AdminPage>} />
              </Route>
            </Route>
            <Route element={<Layout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/send" element={<SendPayment />} />
              <Route path="/wallet" element={<Wallet />} />
              <Route path="/history" element={<History />} />
              <Route path="/transactions/:id" element={<TransactionDetails />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/users/:id" element={<PublicProfile />} />
              <Route path="/complaints" element={<Complaints />} />
              <Route
                path="/trust"
                element={(
                  <Suspense fallback={<Loader label="Loading your Trust Score…" />}>
                    <Trust />
                  </Suspense>
                )}
              />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
          </Routes>
          <ToastStack />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
