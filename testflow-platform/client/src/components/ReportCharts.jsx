import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'

const STATUS_COLORS = {
  passed: '#059669',
  failed: '#DC2626',
  blocked: '#D97706',
  skipped: '#9CA3AF',
  not_executed: '#2563EB',
}

const SEVERITY_COLORS = {
  fatal: '#DC2626',
  severe: '#EF4444',
  normal: '#F97316',
  tip: '#9CA3AF',
}

const PRIORITY_COLORS = {
  P0: '#DC2626',
  P1: '#EF4444',
  P2: '#F97316',
  P3: '#2563EB',
  P4: '#9CA3AF',
}

export function ExecutionDonutChart({ data = [] }) {
  if (!data || data.length === 0) {
    return <p className="text-sm text-gray-400 text-center py-8">暂无执行数据</p>
  }

  const chartData = data.map((item) => ({
    name: statusLabel(item.status || item.name),
    value: item.count || item.value,
    color: STATUS_COLORS[item.status] || '#9CA3AF',
  }))

  return (
    <div className="w-full h-72">
      <ResponsiveContainer>
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={100}
            paddingAngle={2}
            dataKey="value"
          >
            {chartData.map((entry, index) => (
              <Cell key={index} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    </div>
  )
}

export function BugSeverityBarChart({ data = [] }) {
  if (!data || data.length === 0) {
    return <p className="text-sm text-gray-400 text-center py-8">暂无缺陷数据</p>
  }

  const chartData = data.map((item) => ({
    name: severityLabel(item.severity || item.name),
    count: item.count || item.value,
    fill: SEVERITY_COLORS[item.severity] || '#9CA3AF',
  }))

  return (
    <div className="w-full h-72">
      <ResponsiveContainer>
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="name" />
          <YAxis allowDecimals={false} />
          <Tooltip />
          <Bar dataKey="count" name="数量" fill="#4F46E5" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function BugPriorityBarChart({ data = [] }) {
  if (!data || data.length === 0) {
    return <p className="text-sm text-gray-400 text-center py-8">暂无缺陷数据</p>
  }

  const chartData = data.map((item) => ({
    name: item.priority || item.name,
    count: item.count || item.value,
    fill: PRIORITY_COLORS[item.priority] || '#9CA3AF',
  }))

  return (
    <div className="w-full h-72">
      <ResponsiveContainer>
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="name" />
          <YAxis allowDecimals={false} />
          <Tooltip />
          <Bar dataKey="count" name="数量" fill="#059669" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function statusLabel(s) {
  const map = {
    passed: '通过', failed: '失败', blocked: '阻塞',
    skipped: '跳过', not_executed: '未执行',
  }
  return map[s] || s
}

function severityLabel(s) {
  const map = {
    fatal: '致命', severe: '严重', normal: '一般',
    tip: '提示',
  }
  return map[s] || s
}
