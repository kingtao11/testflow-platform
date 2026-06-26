import { useState, useRef, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { executionAPI, iterationAPI, userAPI } from '../api'
import { useToast } from '../context/ToastContext'
import Tag from '../components/Tag'
import StatsCard from '../components/StatsCard'
import Modal from '../components/Modal'
import BugForm from '../components/BugForm'
import AddCasesModal from '../components/AddCasesModal'
import dayjs from 'dayjs'

const statusOptions = [
  { value: '', label: '全部状态' },
  { value: 'not_executed', label: '未执行' },
  { value: 'passed', label: '通过' },
  { value: 'failed', label: '失败' },
  { value: 'blocked', label: '阻塞' },
  { value: 'skipped', label: '跳过' },
]

export default function Execution() {
  const { projectId = '1', iterationId } = useParams()
  const queryClient = useQueryClient()
  const toast = useToast()

  const [filters, setFilters] = useState({ status: '', assignee_id: '' })
  const [showBugModal, setShowBugModal] = useState(false)
  const [bugPrefill, setBugPrefill] = useState(null)
  const [showNoteModal, setShowNoteModal] = useState(false)
  const [noteCaseId, setNoteCaseId] = useState(null)
  const [noteText, setNoteText] = useState('')
  const [showAddCasesModal, setShowAddCasesModal] = useState(false)

  // Checkbox selection for batch operations
  const [selectedIds, setSelectedIds] = useState([])  // case_ids
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false)
  const [removeTarget, setRemoveTarget] = useState(null)  // { type: 'single'|'batch', caseId?: id, title?: string }

  // Assignee inline edit
  const [editingAssignee, setEditingAssignee] = useState(null)  // case_id being edited
  const [assigneeDropdownOpen, setAssigneeDropdownOpen] = useState(false)  // batch assign dropdown
  const [showBatchAssignDropdown, setShowBatchAssignDropdown] = useState(false)

  const { data: iterationData } = useQuery({
    queryKey: ['iteration', projectId, iterationId],
    queryFn: () => iterationAPI.get(iterationId),
  })

  const { data: execData, isLoading } = useQuery({
    queryKey: ['execution', projectId, iterationId, filters],
    queryFn: () => executionAPI.listCases(iterationId, filters),
  })

  // Fetch project members for assignee editing
  const { data: usersData } = useQuery({
    queryKey: ['users', projectId],
    queryFn: () => userAPI.list(projectId),
  })
  const members = usersData?.data?.data || []

  const iteration = iterationData?.data?.data || iterationData?.data || {}
  const executions = execData?.data?.data || execData?.data || []
  const iterationStats = iteration.stats || {}

  const executeMutation = useMutation({
    mutationFn: ({ caseId, data }) => executionAPI.executeCase(iterationId, caseId, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['execution'])
      queryClient.invalidateQueries(['iteration'])
    },
    onError: (err) => toast.error(err.response?.data?.message || '执行失败'),
  })

  const createBugMutation = useMutation({
    mutationFn: (data) => bugAPI.create(projectId, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['execution'])
      setShowBugModal(false)
      setBugPrefill(null)
      toast.success('缺陷创建成功')
    },
    onError: (err) => toast.error(err.response?.data?.message || '创建缺陷失败'),
  })

  // Remove case from iteration
  const removeMutation = useMutation({
    mutationFn: ({ type, caseId, caseIds }) => {
      if (type === 'single') return iterationAPI.removeCase(iterationId, caseId)
      return iterationAPI.batchRemove(iterationId, { case_ids: caseIds })
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['execution'])
      queryClient.invalidateQueries(['iteration'])
      setShowRemoveConfirm(false)
      setRemoveTarget(null)
      setSelectedIds([])
      toast.success('已移除')
    },
    onError: (err) => toast.error(err.response?.data?.error || '移除失败'),
  })

  // Update single assignee
  const updateAssigneeMutation = useMutation({
    mutationFn: ({ caseId, assignee_id }) => iterationAPI.updateCaseAssignee(iterationId, caseId, { assignee_id }),
    onSuccess: () => {
      queryClient.invalidateQueries(['execution'])
      setEditingAssignee(null)
    },
    onError: (err) => toast.error(err.response?.data?.error || '更新执行人失败'),
  })

  // Batch assign
  const batchAssignMutation = useMutation({
    mutationFn: ({ case_ids, assignee_id }) => iterationAPI.batchAssign(iterationId, { case_ids, assignee_id }),
    onSuccess: (response) => {
      const updated = response?.data?.data?.updated || 0
      toast.success(`已分配 ${updated} 条用例的执行人`)
      queryClient.invalidateQueries(['execution'])
      setSelectedIds([])
      setShowBatchAssignDropdown(false)
    },
    onError: (err) => toast.error(err.response?.data?.error || '批量分配失败'),
  })

  const handleQuickAction = (exec, status) => {
    executeMutation.mutate({ caseId: exec.case_id, data: { status } })
  }

  // Toggle single checkbox
  const toggleSelect = (caseId) => {
    setSelectedIds(prev =>
      prev.includes(caseId) ? prev.filter(id => id !== caseId) : [...prev, caseId]
    )
  }

  // Toggle all checkboxes
  const toggleAll = () => {
    const allIds = executions.map(e => e.case_id)
    if (selectedIds.length === allIds.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(allIds)
    }
  }

  // Handle remove single
  const handleRemoveSingle = (exec) => {
    setRemoveTarget({ type: 'single', caseId: exec.case_id, title: exec.title })
    setShowRemoveConfirm(true)
  }

  // Handle remove batch
  const handleRemoveBatch = () => {
    setRemoveTarget({ type: 'batch', caseIds: selectedIds })
    setShowRemoveConfirm(true)
  }

  // Handle batch assign
  const handleBatchAssign = (assigneeId) => {
    if (selectedIds.length === 0) return
    batchAssignMutation.mutate({ case_ids: selectedIds, assignee_id: assigneeId || null })
  }

  // Handle inline assignee change
  const handleAssigneeChange = (caseId, assigneeId) => {
    updateAssigneeMutation.mutate({ caseId, assignee_id: assigneeId || null })
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold text-gray-900">{iteration.name || '执行详情'}</h1>
          {/* + 关联用例 button */}
          <button
            onClick={() => setShowAddCasesModal(true)}
            className="btn-secondary btn-sm inline-flex items-center gap-1.5"
          >
            <svg className="w-4.5 h-4.5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            关联用例
          </button>
        </div>
        {iteration.start_date && (
          <p className="text-sm text-gray-500">
            {iteration.start_date} ~ {iteration.end_date || '至今'}
          </p>
        )}
      </div>

      {/* Stats Bar */}
      <div className="grid grid-cols-5 gap-4">
        <StatsCard label="全部" value={iterationStats.total || executions.length} color="indigo" />
        <StatsCard label="通过" value={iterationStats.passed || 0} color="emerald" />
        <StatsCard label="失败" value={iterationStats.failed || 0} color="red" />
        <StatsCard label="阻塞" value={iterationStats.blocked || 0} color="amber" />
        <StatsCard label="未执行" value={iterationStats.not_executed || 0} color="blue" />
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex items-center gap-3">
          <select
            value={filters.status}
            onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}
            className="select-field w-32"
          >
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <input
            type="text"
            value={filters.assignee_id}
            onChange={(e) => setFilters((prev) => ({ ...prev, assignee_id: e.target.value }))}
            placeholder="筛选经办人ID"
            className="input-field w-40"
          />
        </div>
      </div>

      {/* Batch Action Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-3 mb-4 flex items-center justify-between">
          <span className="text-sm font-medium text-indigo-700">已选 {selectedIds.length} 条</span>
          <div className="flex items-center gap-3">
            {/* Batch assign dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowBatchAssignDropdown(!showBatchAssignDropdown)}
                className="btn-secondary btn-sm inline-flex items-center gap-1"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                分配执行人
              </button>
              {showBatchAssignDropdown && (
                <div className="absolute top-full left-0 mt-1 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-10 max-h-48 overflow-y-auto min-w-[160px]">
                  <div
                    onClick={() => handleBatchAssign(null)}
                    className="px-3 py-2 text-sm text-gray-400 hover:bg-gray-50 cursor-pointer"
                  >
                    清除分配
                  </div>
                  {members.map(m => (
                    <div
                      key={m.id}
                      onClick={() => handleBatchAssign(m.id)}
                      className="px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 cursor-pointer"
                    >
                      {m.display_name || m.username}
                      <span className="text-xs text-gray-400 ml-1">({m.role})</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={handleRemoveBatch}
              className="px-3 py-1.5 text-sm bg-red-100 text-red-700 rounded hover:bg-red-200 transition-colors"
            >
              批量移除
            </button>
            <button
              onClick={() => setSelectedIds([])}
              className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              取消选择
            </button>
          </div>
        </div>
      )}

      {/* Execution Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="w-12 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.length === executions.length && executions.length > 0}
                    onChange={toggleAll}
                    className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                  />
                </th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-12">#</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3">标题</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-20">优先级</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-24">经办人</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-24">状态</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-40">备注</th>
                <th className="text-right text-xs font-medium text-gray-500 uppercase px-4 py-3 w-56">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr><td colSpan={8} className="text-center py-12 text-gray-400">加载中...</td></tr>
              ) : executions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-gray-400">
                    此迭代暂无关联用例，点击「关联用例」添加
                  </td>
                </tr>
              ) : (
                executions.map((exec) => (
                  <tr key={exec.case_id} className="hover:bg-gray-50 transition-colors">
                    {/* Checkbox */}
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(exec.case_id)}
                        onChange={() => toggleSelect(exec.case_id)}
                        className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-400">{exec.case_number || exec.case_id}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 font-medium">
                      {exec.title || '-'}
                    </td>
                    <td className="px-4 py-3"><Tag>{exec.priority || 'P2'}</Tag></td>
                    {/* Assignee - inline editable */}
                    <td className="px-4 py-3">
                      {editingAssignee === exec.case_id ? (
                        <select
                          value={exec.assignee_id || ''}
                          onChange={(e) => handleAssigneeChange(exec.case_id, e.target.value)}
                          onBlur={() => setEditingAssignee(null)}
                          autoFocus
                          className="select-field w-24 text-sm"
                        >
                          <option value="">未分配</option>
                          {members.map(m => (
                            <option key={m.id} value={m.id}>{m.display_name || m.username}</option>
                          ))}
                        </select>
                      ) : (
                        <span
                          onClick={() => setEditingAssignee(exec.case_id)}
                          className={`text-sm cursor-pointer px-1 rounded hover:bg-gray-50 ${
                            exec.assignee_name ? 'text-gray-600' : 'text-gray-400 italic'
                          }`}
                        >
                          {updateAssigneeMutation.isPending && updateAssigneeMutation.variables?.caseId === exec.case_id ? (
                            <span className="inline-flex items-center">
                              {exec.assignee_name || '未分配'}
                              <svg className="w-3 h-3 animate-spin ml-1 text-gray-400" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                              </svg>
                            </span>
                          ) : (
                            exec.assignee_name || '未分配'
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3"><Tag>{exec.execution_status}</Tag></td>
                    <td className="px-4 py-3 text-sm text-gray-500 max-w-[200px] truncate">
                      {exec.execution_note || '-'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1 items-center">
                        <button
                          onClick={() => handleQuickAction(exec, 'passed')}
                          className="btn-xs bg-emerald-600 text-white rounded hover:bg-emerald-700"
                        >
                          通过
                        </button>
                        <button
                          onClick={() => handleQuickAction(exec, 'failed')}
                          className="btn-xs bg-red-600 text-white rounded hover:bg-red-700"
                        >
                          失败
                        </button>
                        <button
                          onClick={() => handleQuickAction(exec, 'blocked')}
                          className="btn-xs bg-amber-600 text-white rounded hover:bg-amber-700"
                        >
                          阻塞
                        </button>
                        <button
                          onClick={() => handleQuickAction(exec, 'skipped')}
                          className="btn-xs bg-gray-500 text-white rounded hover:bg-gray-600"
                        >
                          跳过
                        </button>
                        {exec.execution_status === 'failed' && (
                          <button
                            onClick={() => {
                              setBugPrefill({
                                case_id: exec.case_id,
                                title: exec.title,
                                expected_result: exec.expected_result,
                                iteration_id: iterationId,
                              })
                              setShowBugModal(true)
                            }}
                            className="btn-xs bg-red-100 text-red-700 rounded hover:bg-red-200"
                          >
                            Bug
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setNoteCaseId(exec.case_id)
                            setNoteText(exec.execution_note || '')
                            setShowNoteModal(true)
                          }}
                          className="btn-xs bg-gray-100 text-gray-600 rounded hover:bg-gray-200"
                        >
                          备注
                        </button>
                        {/* Remove button */}
                        <button
                          onClick={() => handleRemoveSingle(exec)}
                          className="btn-xs bg-gray-100 text-gray-600 rounded hover:bg-red-50 hover:text-red-600 transition-colors"
                        >
                          移除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* AddCasesModal */}
      <AddCasesModal
        isOpen={showAddCasesModal}
        onClose={() => setShowAddCasesModal(false)}
        iterationId={iterationId}
        iterationName={iteration.name}
      />

      {/* Bug Modal */}
      <Modal
        isOpen={showBugModal}
        onClose={() => { setShowBugModal(false); setBugPrefill(null) }}
        title="创建缺陷"
        size="lg"
      >
        <BugForm
          prefillCase={bugPrefill}
          onSubmit={(data) => createBugMutation.mutate(data)}
          onCancel={() => { setShowBugModal(false); setBugPrefill(null) }}
          loading={createBugMutation.isPending}
        />
      </Modal>

      {/* Note Modal */}
      <Modal
        isOpen={showNoteModal}
        onClose={() => { setShowNoteModal(false); setNoteCaseId(null); setNoteText('') }}
        title="添加备注"
        size="sm"
        footer={
          <>
            <button
              onClick={() => { setShowNoteModal(false); setNoteCaseId(null); setNoteText('') }}
              className="btn-secondary"
            >
              取消
            </button>
            <button
              onClick={() => {
                if (noteCaseId) {
                  executeMutation.mutate({ caseId: noteCaseId, data: { note: noteText } })
                  setShowNoteModal(false)
                  setNoteCaseId(null)
                  setNoteText('')
                }
              }}
              className="btn-primary"
            >
              保存
            </button>
          </>
        }
      >
        <textarea
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          className="input-field"
          rows={4}
          placeholder="输入备注信息"
        />
      </Modal>

      {/* Remove Confirm Modal */}
      <Modal
        isOpen={showRemoveConfirm}
        onClose={() => { setShowRemoveConfirm(false); setRemoveTarget(null) }}
        title="移除用例"
        size="sm"
      >
        <div className="text-center py-4">
          {/* Warning icon */}
          <svg className="w-8 h-8 text-amber-500 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.738-3.218l-6.928-12.404c-.779-1.444-2.819-1.444-3.598 0L3.186 16.782c-.764 1.552.198 3.218 1.738 3.218z" />
          </svg>

          {removeTarget?.type === 'single' ? (
            <p className="text-sm text-gray-700">
              确定将「{removeTarget.title}」从当前迭代移除？
            </p>
          ) : (
            <p className="text-sm text-gray-700">
              确定将选中的 {removeTarget?.caseIds?.length} 条用例从当前迭代移除？
            </p>
          )}
          <p className="text-xs text-gray-400 mt-1">执行记录将保留。</p>
        </div>

        <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
          <button
            onClick={() => { setShowRemoveConfirm(false); setRemoveTarget(null) }}
            className="btn-secondary"
          >
            取消
          </button>
          <button
            onClick={() => {
              if (removeTarget?.type === 'single') {
                removeMutation.mutate({ type: 'single', caseId: removeTarget.caseId })
              } else {
                removeMutation.mutate({ type: 'batch', caseIds: removeTarget.caseIds })
              }
            }}
            disabled={removeMutation.isPending}
            className="px-4 py-2 text-sm font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
          >
            {removeMutation.isPending ? '移除中...' : '确认移除'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
