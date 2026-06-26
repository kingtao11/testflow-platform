export default function Pagination({ current = 1, total = 1, pageSize = 20, totalItems = 0, onChange }) {
  if (total <= 1) return null

  const pages = []
  const maxVisible = 5
  let start = Math.max(1, current - Math.floor(maxVisible / 2))
  let end = Math.min(total, start + maxVisible - 1)
  if (end - start + 1 < maxVisible) {
    start = Math.max(1, end - maxVisible + 1)
  }

  for (let i = start; i <= end; i++) {
    pages.push(i)
  }

  return (
    <div className="flex items-center justify-between mt-4">
      <p className="text-sm text-gray-500">
        共 {totalItems} 条
      </p>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onChange(current - 1)}
          disabled={current <= 1}
          className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          上一页
        </button>
        {start > 1 && (
          <>
            <button
              onClick={() => onChange(1)}
              className="w-9 h-9 text-sm border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              1
            </button>
            {start > 2 && <span className="px-1 text-gray-400">...</span>}
          </>
        )}
        {pages.map((page) => (
          <button
            key={page}
            onClick={() => onChange(page)}
            className={`w-9 h-9 text-sm rounded-lg ${
              page === current
                ? 'bg-indigo-600 text-white'
                : 'border border-gray-300 hover:bg-gray-50'
            }`}
          >
            {page}
          </button>
        ))}
        {end < total && (
          <>
            {end < total - 1 && <span className="px-1 text-gray-400">...</span>}
            <button
              onClick={() => onChange(total)}
              className="w-9 h-9 text-sm border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              {total}
            </button>
          </>
        )}
        <button
          onClick={() => onChange(current + 1)}
          disabled={current >= total}
          className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          下一页
        </button>
      </div>
    </div>
  )
}
