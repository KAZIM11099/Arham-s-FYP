import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

function AdminRoute() {
  const { user } = useAuth()
  return user?.role === 'admin' ? <Outlet /> : <Navigate to="/dashboard" replace />
}

export default AdminRoute
