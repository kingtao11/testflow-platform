export default function ProgressBar({ value = 0, max = 100, color = 'indigo', size = 'md', showLabel = true }) {
  const pct = max > 0 ? Math.min(Math.round((value / max) * 100), 100) : 0

  const colorMap = {
    indigo: 'bg-indigo-600',
    emerald: 'bg-emerald-600',
    red: 'bg-red-600',
    amber: 'bg-amber-600',
    blue: 'bg-blue-600',
  }

  const sizeMap = {
    sm: 'h-1.5',
    md: 'h-2',
    lg: 'h-3',
  }

  return (
    <div className="w-full">
      <div className={`w-full bg-gray-200 rounded-full ${sizeMap[size]}`}>
        <div
          className={`${sizeMap[size]} rounded-full ${colorMap[color]} transition-all duration-500`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <p className="text-xs text-gray-500 mt-1">{pct}%</p>
      )}
    </div>
  )
}
