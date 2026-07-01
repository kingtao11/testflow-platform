import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import TestCases from './pages/TestCases'
import Iterations from './pages/Iterations'
import Execution from './pages/Execution'
import Bugs from './pages/Bugs'
import Reports from './pages/Reports'
import AIConfig from './pages/AIConfig'
import AIStats from './pages/AIStats'
import PromptTemplates from './pages/PromptTemplates'
import SmtpConfig from './pages/SmtpConfig'

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/projects/1/testcases" replace />} />
        <Route path="projects/:projectId/testcases" element={<TestCases />} />
        <Route path="projects/:projectId/iterations" element={<Iterations />} />
        <Route path="projects/:projectId/iterations/:iterationId/execution" element={<Execution />} />
        <Route path="projects/:projectId/bugs" element={<Bugs />} />
        <Route path="projects/:projectId/reports" element={<Reports />} />
        <Route path="projects/:projectId/ai/config" element={<AIConfig />} />
        <Route path="projects/:projectId/ai/stats" element={<AIStats />} />
        <Route path="projects/:projectId/ai/templates" element={<PromptTemplates />} />
        <Route path="projects/:projectId/smtp-config" element={<SmtpConfig />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
