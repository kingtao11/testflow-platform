import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const navItems = [
  { path: '/testcases', label: '测试用例', icon: 'TC' },
  { path: '/iterations', label: '测试迭代', icon: 'IT' },
  { path: '/bugs', label: '缺陷管理', icon: 'BG' },
  { path: '/reports', label: '测试报告', icon: 'RP' },
]

const aiNavItems = [
  { path: '/ai/stats', label: 'AI 统计', icon: '✨' },
  { path: '/ai/templates', label: 'Prompt 模板', icon: '📋' },
  { path: '/ai/config', label: 'AI 配置', icon: '⚙' },
]

const systemNavItems = [
  { path: '/smtp-config', label: '邮件配置', icon: '✉' },
]

export default function Sidebar() {
  const { user, logout } = useAuth()
  const location = useLocation()

  const getProjectPath = (suffix) => {
    const parts = location.pathname.split('/')
    const projectIdx = parts.indexOf('projects')
    const projectId = projectIdx >= 0 ? parts[projectIdx + 1] : '1'
    return `/projects/${projectId}${suffix}`
  }

  return (
    <aside className="w-60 bg-gray-900 text-white flex flex-col h-screen fixed left-0 top-0 z-30">
      <div className="px-5 py-6 border-b border-gray-700">
        <h1 className="text-xl font-bold tracking-tight">
          <span className="text-indigo-400">Test</span>Flow
        </h1>
        <p className="text-xs text-gray-400 mt-1">测试管理平台</p>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const to = getProjectPath(item.path)
          const isActive = location.pathname.includes(item.path)
          return (
            <NavLink
              key={item.path}
              to={to}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                isActive
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-300 hover:bg-gray-800 hover:text-white'
              }`}
            >
              <span className="flex-shrink-0 w-8 h-8 rounded-md bg-gray-700 flex items-center justify-center text-xs font-bold">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </NavLink>
          )
        })}

        <div className="pt-3 pb-1 px-3">
          <p className="text-[10px] uppercase tracking-wider text-gray-500 font-medium">AI 助手</p>
        </div>
        {aiNavItems.map((item) => {
          const to = getProjectPath(item.path)
          const isActive = location.pathname.includes(item.path.replace('/', ''))
          return (
            <NavLink
              key={item.path}
              to={to}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                isActive
                  ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white'
                  : 'text-gray-300 hover:bg-gray-800 hover:text-white'
              }`}
            >
              <span className="flex-shrink-0 w-8 h-8 rounded-md bg-gradient-to-br from-indigo-700 to-purple-700 flex items-center justify-center text-sm">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </NavLink>
          )
        })}

        <div className="pt-3 pb-1 px-3">
          <p className="text-[10px] uppercase tracking-wider text-gray-500 font-medium">系统配置</p>
        </div>
        {systemNavItems.map((item) => {
          const to = getProjectPath(item.path)
          const isActive = location.pathname.includes(item.path)
          return (
            <NavLink
              key={item.path}
              to={to}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                isActive
                  ? 'bg-teal-600 text-white'
                  : 'text-gray-300 hover:bg-gray-800 hover:text-white'
              }`}
            >
              <span className="flex-shrink-0 w-8 h-8 rounded-md bg-teal-700 flex items-center justify-center text-sm">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      <div className="px-3 py-4 border-t border-gray-700">
        <div className="flex items-center gap-3 px-3 py-2">
          <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-sm font-bold">
            {user?.username?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{user?.username || '用户'}</p>
            <p className="text-xs text-gray-400 truncate">{user?.email || ''}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="mt-2 w-full text-left px-3 py-2 text-sm text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
        >
          退出登录
        </button>
      </div>
    </aside>
  )
}
