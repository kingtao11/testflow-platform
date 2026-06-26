import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { aiAPI } from '../api'
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'

const DIMENSION_COLORS = {
  functional: '#10B981',
  boundary: '#F59E0B',
  exception: '#EF4444',
  compatibility: '#3B82F6',
  security: '#8B5CF6',
}

const DIMENSION_LABELS = {
  functional: '功能验证',
  boundary: '边界值',
  exception: '异常场景',
  compatibility: '兼容性',
  security: '安全性',
}

export default function AIStatsPage() {
  const { projectId = '1' } = useParams()

  const { data: statsData, isLoading } = useQuery({
    queryKey: ['ai-stats', projectId],
    queryFn: () => aiAPI.stats(projectId),
  })

  const stats = statsData?.data?.data || {}
  const quota = stats.user_quota || {}

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div></div>
  }

  const dimensionData = Object.entries(stats.by_dimension || {}).map(([key, value]) => ({
    name: DIMENSION_LABELS[key] || key,
    value,
    color: DIMENSION_COLORS[key] || '#6B7280',
  }))

  const userData = (stats.by_user || []).map(u => ({
    name: u.display_name,
    生成次数: u.generations,
    采纳次数: u.adopted,
    Token消耗: Math.round(u.tokens_used / 1000),
  }))

  const adoptionRate = stats.adoption_rate ? (stats.adoption_rate * 100).toFixed(1) : '0.0'

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-gray-900">AI 生成统计</h1>

      {/* Stats Cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-sm text-gray-500">总生成次数</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_generations || 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">生成用例数</p>
          <p className="text-2xl font-bold text-indigo-600 mt-1">{stats.total_cases_generated || 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">采纳用例数</p>
          <p className="text-2xl font-bold text-green-600 mt-1">{stats.total_cases_adopted || 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-gray-500">采纳率</p>
          <p className="text-2xl font-bold text-purple-600 mt-1">{adoptionRate}%</p>
        </div>
      </div>

      {/* User Quota */}
      {quota.allowed && (
        <div className="card p-4">
          <h3 className="text-sm font-medium text-gray-700 mb-3">我的额度</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="flex justify-between text-xs text-gray-500 mb-1">
                <span>今日用量</span>
                <span>{quota.dailyUsed || 0}/{quota.dailyLimit || 20} 次</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-indigo-600 h-2 rounded-full transition-all"
                  style={{ width: `${Math.min(100, ((quota.dailyUsed || 0) / (quota.dailyLimit || 20)) * 100)}%` }}
                ></div>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs text-gray-500 mb-1">
                <span>本月 Token</span>
                <span>{((quota.monthlyTokensUsed || 0) / 1000).toFixed(0)}k/{((quota.monthlyBudget || 500000) / 1000).toFixed(0)}k</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-purple-600 h-2 rounded-full transition-all"
                  style={{ width: `${Math.min(100, ((quota.monthlyTokensUsed || 0) / (quota.monthlyBudget || 500000)) * 100)}%` }}
                ></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-2 gap-6">
        {/* Dimension Distribution */}
        <div className="card p-5">
          <h3 className="text-sm font-medium text-gray-700 mb-4">维度分布</h3>
          {dimensionData.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie
                  data={dimensionData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={90}
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {dimensionData.map((entry, index) => (
                    <Cell key={index} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[250px] flex items-center justify-center text-gray-400 text-sm">暂无数据</div>
          )}
        </div>

        {/* Token Usage */}
        <div className="card p-5">
          <h3 className="text-sm font-medium text-gray-700 mb-4">Token 消耗</h3>
          <div className="space-y-3 mt-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-600">输入 Token</span>
              <span className="text-sm font-medium text-gray-900">{(stats.total_input_tokens || 0).toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-600">输出 Token</span>
              <span className="text-sm font-medium text-gray-900">{(stats.total_output_tokens || 0).toLocaleString()}</span>
            </div>
            <div className="border-t pt-3 flex items-center justify-between">
              <span className="text-sm font-medium text-gray-700">合计</span>
              <span className="text-sm font-bold text-indigo-600">{((stats.total_input_tokens || 0) + (stats.total_output_tokens || 0)).toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>

      {/* User Ranking */}
      <div className="card p-5">
        <h3 className="text-sm font-medium text-gray-700 mb-4">用户排行</h3>
        {userData.length > 0 ? (
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={userData}>
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="生成次数" fill="#4F46E5" radius={[4, 4, 0, 0]} />
              <Bar dataKey="采纳次数" fill="#10B981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-[250px] flex items-center justify-center text-gray-400 text-sm">暂无数据</div>
        )}
      </div>
    </div>
  )
}
