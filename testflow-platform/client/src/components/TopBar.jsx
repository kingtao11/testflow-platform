import { useLocation, Link } from 'react-router-dom'

const breadcrumbMap = {
  testcases: '测试用例',
  iterations: '测试迭代',
  execution: '执行详情',
  bugs: '缺陷管理',
  reports: '测试报告',
}

export default function TopBar() {
  const location = useLocation()
  const pathParts = location.pathname.split('/').filter(Boolean)
  const projectsIdx = pathParts.indexOf('projects')

  const breadcrumbs = []
  if (projectsIdx >= 0) {
    breadcrumbs.push({ label: '项目', path: null })
    for (let i = projectsIdx + 1; i < pathParts.length; i++) {
      const part = pathParts[i]
      const key = breadcrumbMap[part]
      if (key) {
        breadcrumbs.push({
          label: key,
          path: '/' + pathParts.slice(0, i + 1).join('/'),
        })
      }
    }
  }

  return (
    <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6 sticky top-0 z-20">
      <div className="flex items-center gap-2 text-sm">
        {breadcrumbs.map((crumb, idx) => (
          <span key={idx} className="flex items-center gap-2">
            {idx > 0 && <span className="text-gray-300">/</span>}
            {crumb.path ? (
              <Link to={crumb.path} className="text-gray-500 hover:text-indigo-600 transition-colors">
                {crumb.label}
              </Link>
            ) : (
              <span className="text-gray-900 font-medium">{crumb.label}</span>
            )}
          </span>
        ))}
      </div>

      <div className="flex items-center gap-4">
        <div className="relative">
          <input
            type="text"
            placeholder="搜索..."
            className="w-64 pl-9 pr-4 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
          />
          <svg className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
      </div>
    </header>
  )
}
