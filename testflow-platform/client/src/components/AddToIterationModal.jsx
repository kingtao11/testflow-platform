import { useState, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { iterationAPI } from '../api'
import { useToast } from '../context/ToastContext'
import Modal from './Modal'

const statusGroups = [
  { key: 'in_progress', label: '进行中', dotColor: 'text-blue-500', bgColor: 'bg-blue-50', hoverColor: 'hover:bg-blue-100' },
  { key: 'not_started', label: '未开始', dotColor: 'text-gray-400', bgColor: 'bg-gray-50', hoverColor: 'hover:bg-gray-100' },
  { key: 'completed', label: '已完成', dotColor: 'text-emerald-500', bgColor: 'bg-emerald-50', hoverColor: 'hover:bg-emerald-100' },
]

export default function AddToIterationModal({ isOpen, onClose, selectedCaseIds }) {
  const { projectId = '1' } = useParams()
  const queryClient = useQueryClient()
  const toast = useToast()

  const [selectedIterationId, setSelectedIterationId] = useState(null)

  // Fetch iterations for the project
  const { data: iterationsData, isLoading } = useQuery({
    queryKey: ['iterations', projectId],
    queryFn: () => iterationAPI.list(projectId),
    enabled: isOpen,
  })

  const iterations = iterationsData?.data?.data || iterationsData?.data || []

  // Group iterations by calculated_status
  const groupedIterations = useMemo(() => {
    const groups = {}
    statusGroups.forEach(g => { groups[g.key] = [] })
    iterations.forEach(it => {
      const status = it.calculated_status || 'not_started'
      if (!groups[status]) groups[status] = []
      groups[status].push(it)
    })
    return groups
  }, [iterations])

  // Add cases to iteration mutation
  const addMutation = useMutation({
    mutationFn: ({ iterationId, caseIds }) => iterationAPI.addCases(iterationId, { case_ids: caseIds }),
    onSuccess: (response, variables) => {
      const added = response?.data?.data?.added || 0
      const iterName = iterations.find(it => it.id === variables.iterationId)?.name || ''
      toast.success(`已添加 ${added} 条用例到 ${iterName}`)
      queryClient.invalidateQueries(['execution'])
      queryClient.invalidateQueries(['iteration'])
      queryClient.invalidateQueries(['cases'])
      setSelectedIterationId(null)
      onClose()
    },
    onError: (err) => toast.error(err.response?.data?.error || '添加失败'),
  })

  const handleConfirm = () => {
    if (!selectedIterationId || !selectedCaseIds?.length) return
    addMutation.mutate({ iterationId: selectedIterationId, caseIds: selectedCaseIds })
  }

  const getIterName = (it) => it.name || '未命名迭代'

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="添加到迭代"
      size="md"
    >
      {isLoading ? (
        <p className="text-sm text-gray-400 text-center py-8">加载中...</p>
      ) : iterations.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">暂无迭代，请先创建迭代</p>
      ) : (
        <div className="space-y-4">
          {statusGroups.map((group, idx) => {
            const items = groupedIterations[group.key] || []
            if (items.length === 0) return null
            return (
              <div key={group.key}>
                <div className={`flex items-center gap-1.5 mb-2 ${idx === 0 ? '' : 'mt-4'}`}>
                  <span className={`w-2 h-2 rounded-full ${group.dotColor}`}></span>
                  <span className={`text-xs font-medium uppercase tracking-wide ${group.dotColor.replace('500', '600')}`}>
                    {group.label}
                  </span>
                </div>
                <div className={`space-y-2 rounded-lg ${group.bgColor} p-2`}>
                  {items.map(it => {
                    const isSelected = selectedIterationId === it.id
                    const caseCount = it.stats?.total || 0
                    return (
                      <div
                        key={it.id}
                        onClick={() => setSelectedIterationId(it.id)}
                        className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-white border-2 border-indigo-300 shadow-sm'
                            : `${group.hoverColor} border border-transparent`
                        }`}
                      >
                        {isSelected && (
                          <svg className="w-4 h-4 text-indigo-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                        <div className="flex-1 min-w-0">
                          <span className={`text-sm font-medium ${isSelected ? 'text-indigo-700' : 'text-gray-900'}`}>
                            {getIterName(it)}
                          </span>
                          {it.version && (
                            <span className="text-xs text-gray-500 ml-2">{it.version}</span>
                          )}
                        </div>
                        <span className="text-xs text-gray-400">{caseCount} 条用例</span>
                        {it.start_date && (
                          <span className="text-xs text-gray-400">
                            {it.start_date.slice(5)} ~ {it.end_date?.slice(5) || '至今'}
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Footer */}
      <div className="mt-4 pt-4 border-t border-gray-200 flex justify-end gap-3">
        <button onClick={onClose} className="btn-secondary">取消</button>
        <button
          onClick={handleConfirm}
          disabled={!selectedIterationId || addMutation.isPending}
          className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {addMutation.isPending ? '添加中...' : '确认'}
        </button>
      </div>
    </Modal>
  )
}
