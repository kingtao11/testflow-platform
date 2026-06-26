const tagConfig = {
  // Priority tags
  P0: 'bg-red-100 text-red-700',
  P1: 'bg-orange-100 text-orange-700',
  P2: 'bg-amber-100 text-amber-700',
  P3: 'bg-blue-100 text-blue-700',
  P4: 'bg-gray-100 text-gray-600',

  // Severity tags
  blocker: 'bg-red-100 text-red-700 border-red-200',
  critical: 'bg-red-100 text-red-700 border-red-200',
  major: 'bg-orange-100 text-orange-700 border-orange-200',
  minor: 'bg-amber-100 text-amber-700 border-amber-200',
  trivial: 'bg-gray-100 text-gray-600 border-gray-200',

  // Status tags - Cases/Execution
  passed: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-red-100 text-red-700',
  blocked: 'bg-amber-100 text-amber-700',
  skipped: 'bg-gray-100 text-gray-500',
  not_executed: 'bg-blue-100 text-blue-700',

  // Status tags - Bugs
  pending: 'bg-gray-100 text-gray-700',
  open: 'bg-red-100 text-red-700',
  in_progress: 'bg-blue-100 text-blue-700',
  resolved: 'bg-emerald-100 text-emerald-700',
  to_verify: 'bg-purple-100 text-purple-700',
  closed: 'bg-gray-100 text-gray-500',
  reopened: 'bg-orange-100 text-orange-700',

  // Status tags - Iterations
  not_started: 'bg-gray-100 text-gray-600',
  active: 'bg-blue-100 text-blue-700',
  completed: 'bg-emerald-100 text-emerald-700',

  // Misc
  high: 'bg-red-100 text-red-700',
  medium: 'bg-amber-100 text-amber-700',
  low: 'bg-gray-100 text-gray-600',
}

export default function Tag({ children, className = '' }) {
  const label = String(children).toLowerCase().replace(/\s+/g, '_')
  const colors = tagConfig[label] || tagConfig[children] || 'bg-gray-100 text-gray-600'

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${colors} ${className}`}>
      {children}
    </span>
  )
}
