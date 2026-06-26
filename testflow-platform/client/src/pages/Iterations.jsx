import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { iterationAPI } from '../api'
import { useToast } from '../context/ToastContext'
import Modal from '../components/Modal'
import Tag from '../components/Tag'
import StatsCard from '../components/StatsCard'
import ProgressBar from '../components/ProgressBar'
import IterationForm from '../components/IterationForm'

const tabs = [
  { key: 'all', label: '全部' },
  { key: 'in_progress', label: '进行中' },
  { key: 'not_started', label: '未开始' },
  { key: 'completed', label: '已完成' },
]

export default function Iterations() {
  const { projectId = '1' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()

  const [activeTab, setActiveTab] = useState('all')
  const [showCreateModal, setShowCreateModal] = useState(false)

  const params = {}
  if (activeTab !== 'all') params.status = activeTab

  const { data, isLoading } = useQuery({
    queryKey: ['iterations', projectId, params],
    queryFn: () => iterationAPI.list(projectId, params),
  })

  const iterations = data?.data?.data || data?.data || []

  const stats = {
    total: iterations.length,
    in_progress: iterations.filter((i) => i.status === 'in_progress').length,
    not_started: iterations.filter((i) => i.status === 'not_started').length,
    completed: iterations.filter((i) => i.status === 'completed').length,
  }

  const createMutation = useMutation({
    mutationFn: (data) => iterationAPI.create(projectId, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['iterations'])
      setShowCreateModal(false)
      toast.success('迭代创建成功')
    },
    onError: (err) => toast.error(err.response?.data?.message || '创建失败'),
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-gray-900">测试迭代</h1>
        <button onClick={() => setShowCreateModal(true)} className="btn-primary">
          + 新建迭代
        </button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-4 gap-4">
        <StatsCard label="全部迭代" value={stats.total} color="indigo" />
        <StatsCard label="进行中" value={stats.in_progress} color="blue" />
        <StatsCard label="未开始" value={stats.not_started} color="amber" />
        <StatsCard label="已完成" value={stats.completed} color="emerald" />
      </div>

      {/* Tab Filter */}
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 text-sm rounded-md transition-colors ${
              activeTab === tab.key
                ? 'bg-white text-gray-900 shadow-sm font-medium'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Iteration Grid */}
      {isLoading ? (
        <div className="text-center py-12 text-gray-400">加载中...</div>
      ) : iterations.length === 0 ? (
        <div className="text-center py-12 card">
          <p className="text-gray-400">暂无迭代</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {iterations.map((iter) => {
            const iterStats = iter.stats || {}
            const totalCases = iterStats.total || 0
            const executedCases = (iterStats.passed || 0) + (iterStats.failed || 0) + (iterStats.blocked || 0) + (iterStats.skipped || 0)
            const bugCount = iterStats.bugs || 0
            const execPct = totalCases > 0 ? Math.round((executedCases / totalCases) * 100) : 0

            return (
              <div
                key={iter.id}
                onClick={() => navigate(`/projects/${projectId}/iterations/${iter.id}/execution`)}
                className="card p-5 cursor-pointer hover:shadow-md hover:border-indigo-300 transition-all group"
              >
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Tag>{iter.status || 'not_started'}</Tag>
                      {iter.version && (
                        <span className="text-xs text-gray-400">{iter.version}</span>
                      )}
                    </div>
                    <h3 className="font-semibold text-gray-900 group-hover:text-indigo-600 transition-colors">
                      {iter.name}
                    </h3>
                  </div>
                </div>

                <div className="text-xs text-gray-500 mb-3">
                  {iter.start_date ? (
                    <span>{iter.start_date} ~ {iter.end_date || '至今'}</span>
                  ) : (
                    <span>日期未设定</span>
                  )}
                </div>

                <div className="mb-3">
                  <ProgressBar
                    value={executedCases}
                    max={totalCases || 1}
                    color={execPct >= 100 ? 'emerald' : 'indigo'}
                    size="sm"
                  />
                  <div className="flex justify-between text-xs text-gray-400 mt-1">
                    <span>执行进度</span>
                    <span>{executedCases}/{totalCases}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs text-gray-500 pt-3 border-t border-gray-100">
                  <span>用例: {totalCases}</span>
                  <span>缺陷: {bugCount}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="新建迭代"
      >
        <IterationForm
          onSubmit={(data) => createMutation.mutate(data)}
          onCancel={() => setShowCreateModal(false)}
          loading={createMutation.isPending}
        />
      </Modal>
    </div>
  )
}
