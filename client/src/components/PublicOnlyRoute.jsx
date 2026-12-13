import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import Loader from './Loader'

function PublicOnlyRoute() {
  const { user, loading } = useAuth()

  if (loading) {
    return <Loader label="Checking your session…" page />
  }
  return user
    ? <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace />
    : <Outlet />
}

export default PublicOnlyRoute
