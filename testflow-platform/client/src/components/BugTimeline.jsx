import dayjs from 'dayjs'

export default function BugTimeline({ history = [] }) {
  if (!history || history.length === 0) {
    return <p className="text-sm text-gray-400 text-center py-4">暂无状态变更记录</p>
  }

  const statusLabel = {
    new: '新建',
    confirmed: '已确认',
    fixing: '修复中',
    fixed: '已修复',
    verified: '已验证',
    closed: '已关闭',
  }

  return (
    <div className="relative">
      <div className="absolute left-3 top-0 bottom-0 w-0.5 bg-gray-200" />
      <div className="space-y-4">
        {history.map((item, idx) => (
          <div key={item.id || idx} className="relative pl-8">
            <div className={`absolute left-1.5 top-1 w-3 h-3 rounded-full border-2 border-white ${
              idx === 0 ? 'bg-indigo-600' : 'bg-gray-300'
            }`} />
            <div className="bg-gray-50 rounded-lg p-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-medium text-gray-900">
                  {statusLabel[item.to_status] || item.to_status}
                </span>
                {item.from_status && (
                  <span className="text-xs text-gray-400">
                    {statusLabel[item.from_status] || item.from_status} → {statusLabel[item.to_status] || item.to_status}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-400 mt-1">
                {item.user_name || '系统'}
                {' · '}
                {item.created_at ? dayjs(item.created_at).format('YYYY-MM-DD HH:mm') : ''}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
