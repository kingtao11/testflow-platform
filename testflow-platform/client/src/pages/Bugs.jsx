import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { bugAPI } from '../api'
import { useToast } from '../context/ToastContext'
import Modal from '../components/Modal'
import Tag from '../components/Tag'
import StatsCard from '../components/StatsCard'
import Pagination from '../components/Pagination'
import BugForm from '../components/BugForm'
import BugTimeline from '../components/BugTimeline'
import dayjs from 'dayjs'

const statusLabels = {
  new: '新建',
  confirmed: '已确认',
  fixing: '修复中',
  fixed: '已修复',
  verified: '已验证',
  closed: '已关闭',
}

const nextStatusOptions = {
  new: { label: '确认', status: 'confirmed' },
  confirmed: { label: '开始修复', status: 'fixing' },
  fixing: { label: '标记已修复', status: 'fixed' },
  fixed: { label: '验证通过', status: 'verified' },
  verified: { label: '关闭', status: 'closed' },
  closed: { label: '重新打开', status: 'new' },
}

const severityLabels = {
  fatal: '致命',
  severe: '严重',
  normal: '一般',
  tip: '提示',
}

const priorityLabels = {
  high: '高',
  medium: '中',
  low: '低',
}

export default function Bugs() {
  const { projectId = '1' } = useParams()
  const queryClient = useQueryClient()
  const toast = useToast()

  const [filters, setFilters] = useState({ keyword: '', status: '', severity: '', assignee_id: '', page: 1, limit: 20 })
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showDetail, setShowDetail] = useState(false)
  const [selectedBug, setSelectedBug] = useState(null)
  const [commentText, setCommentText] = useState('')
  const [searchInput, setSearchInput] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: ['bugs', projectId, filters],
    queryFn: () => bugAPI.list(projectId, filters),
  })

  const bugs = data?.data?.data || data?.data || []
  const total = data?.data?.total || data?.data?.pagination?.total || bugs.length
  const stats = data?.data?.stats || data?.data?.summary || {}

  const createBugMutation = useMutation({
    mutationFn: (data) => bugAPI.create(projectId, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['bugs'])
      setShowCreateModal(false)
      toast.success('缺陷创建成功')
    },
    onError: (err) => toast.error(err.response?.data?.message || '创建失败'),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, data }) => bugAPI.changeStatus(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['bugs'])
      toast.success('状态已更新')
    },
    onError: (err) => toast.error(err.response?.data?.message || '操作失败'),
  })

  const commentMutation = useMutation({
    mutationFn: ({ id, content }) => bugAPI.addComment(id, { content }),
    onSuccess: () => {
      queryClient.invalidateQueries(['bugs'])
      setCommentText('')
      toast.success('评论已添加')
    },
    onError: (err) => toast.error(err.response?.data?.message || '评论失败'),
  })

  const handleSearch = () => {
    setFilters((prev) => ({ ...prev, keyword: searchInput, page: 1 }))
  }

  const handleBugClick = async (bug) => {
    try {
      const res = await bugAPI.get(bug.id)
      setSelectedBug(res.data?.data || res.data)
      setShowDetail(true)
    } catch {
      setSelectedBug(bug)
      setShowDetail(true)
    }
  }

  const handleStatusChange = (bug, newStatus) => {
    statusMutation.mutate({ id: bug.id, data: { status: newStatus } })
    if (selectedBug?.id === bug.id) {
      setSelectedBug((prev) => ({ ...prev, status: newStatus }))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-gray-900">缺陷管理</h1>
        <button onClick={() => setShowCreateModal(true)} className="btn-primary">
          + 新建缺陷
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4">
        <StatsCard label="全部缺陷" value={stats.total || bugs.length} color="indigo" />
        <StatsCard label="新建" value={stats.new || 0} color="amber" />
        <StatsCard label="修复中" value={stats.fixing || 0} color="purple" />
        <StatsCard label="已关闭" value={stats.closed || 0} color="emerald" />
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={filters.status}
            onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value, page: 1 }))}
            className="select-field w-32"
          >
            <option value="">全部状态</option>
            <option value="new">新建</option>
            <option value="confirmed">已确认</option>
            <option value="fixing">修复中</option>
            <option value="fixed">已修复</option>
            <option value="verified">已验证</option>
            <option value="closed">已关闭</option>
          </select>

          <select
            value={filters.severity}
            onChange={(e) => setFilters((prev) => ({ ...prev, severity: e.target.value, page: 1 }))}
            className="select-field w-32"
          >
            <option value="">全部严重程度</option>
            <option value="fatal">致命</option>
            <option value="severe">严重</option>
            <option value="normal">一般</option>
            <option value="tip">提示</option>
          </select>

          <div className="flex gap-2 flex-1 max-w-xs">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch() }}
              placeholder="搜索缺陷标题..."
              className="input-field flex-1"
            />
            <button onClick={handleSearch} className="btn-secondary">搜索</button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-12">#</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3">标题</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-20">严重程度</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-16">优先级</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-24">状态</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-24">经办人</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-24">关联用例</th>
                <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-36">更新时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr><td colSpan={8} className="text-center py-12 text-gray-400">加载中...</td></tr>
              ) : bugs.length === 0 ? (
                <tr><td colSpan={8} className="text-center py-12 text-gray-400">暂无缺陷</td></tr>
              ) : (
                bugs.map((bug) => (
                  <tr
                    key={bug.id}
                    onClick={() => handleBugClick(bug)}
                    className="hover:bg-gray-50 transition-colors cursor-pointer"
                  >
                    <td className="px-4 py-3 text-sm text-gray-400">{bug.bug_number || bug.id}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 font-medium">{bug.title}</td>
                    <td className="px-4 py-3"><Tag>{severityLabels[bug.severity] || bug.severity}</Tag></td>
                    <td className="px-4 py-3"><Tag>{priorityLabels[bug.priority] || bug.priority}</Tag></td>
                    <td className="px-4 py-3"><Tag>{statusLabels[bug.status] || bug.status}</Tag></td>
                    <td className="px-4 py-3 text-sm text-gray-600">{bug.assignee_name || '-'}</td>
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {bug.case_id || '-'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-400">
                      {bug.updated_at ? dayjs(bug.updated_at).format('YYYY-MM-DD HH:mm') : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 pb-4">
          <Pagination
            current={filters.page}
            total={Math.ceil(total / filters.limit) || 1}
            totalItems={total}
            onChange={(p) => setFilters((prev) => ({ ...prev, page: p }))}
          />
        </div>
      </div>

      {/* Create Bug Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="新建缺陷"
        size="lg"
      >
        <BugForm
          onSubmit={(data) => createBugMutation.mutate(data)}
          onCancel={() => setShowCreateModal(false)}
          loading={createBugMutation.isPending}
        />
      </Modal>

      {/* Detail Panel */}
      <Modal
        isOpen={showDetail}
        onClose={() => { setShowDetail(false); setSelectedBug(null) }}
        title="缺陷详情"
        size="xl"
      >
        {selectedBug && (
          <div className="space-y-6">
            {/* Info */}
            <div>
              <div className="flex items-center gap-3 mb-3">
                <span className="text-sm text-gray-400">#{selectedBug.bug_number || selectedBug.id}</span>
                <Tag>{severityLabels[selectedBug.severity] || selectedBug.severity}</Tag>
                <Tag>{priorityLabels[selectedBug.priority] || selectedBug.priority}</Tag>
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">{selectedBug.title}</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500">状态:</span>
                  <Tag>{statusLabels[selectedBug.status] || selectedBug.status}</Tag>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500">经办人:</span>
                  <span className="text-sm text-gray-700">{selectedBug.assignee_name || '-'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500">创建人:</span>
                  <span className="text-sm text-gray-700">{selectedBug.created_by_name || '-'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500">关联用例:</span>
                  <span className="text-sm text-indigo-600">
                    {selectedBug.case_id || '-'}
                  </span>
                </div>
              </div>
            </div>

            {/* Description */}
            {selectedBug.description && (
              <div>
                <h4 className="text-sm font-medium text-gray-700 mb-1">详细描述</h4>
                <div className="text-sm text-gray-600 bg-gray-50 rounded-lg p-3 whitespace-pre-wrap">
                  {selectedBug.description}
                </div>
              </div>
            )}

            {/* Status Actions */}
            <div>
              <h4 className="text-sm font-medium text-gray-700 mb-2">状态操作</h4>
              <div className="flex gap-2 flex-wrap">
                {nextStatusOptions[selectedBug.status] && (
                  <button
                    onClick={() => handleStatusChange(selectedBug, nextStatusOptions[selectedBug.status].status)}
                    disabled={statusMutation.isPending}
                    className="btn-primary btn-sm"
                  >
                    {nextStatusOptions[selectedBug.status].label}
                  </button>
                )}
              </div>
            </div>

            {/* Timeline */}
            <div>
              <h4 className="text-sm font-medium text-gray-700 mb-2">状态变更历史</h4>
              <BugTimeline history={selectedBug.status_history || []} />
            </div>

            {/* Comments */}
            <div>
              <h4 className="text-sm font-medium text-gray-700 mb-2">评论</h4>
              <div className="space-y-3 mb-4">
                {(selectedBug.comments || []).length === 0 ? (
                  <p className="text-sm text-gray-400">暂无评论</p>
                ) : (
                  (selectedBug.comments || []).map((comment, idx) => (
                    <div key={comment.id || idx} className="bg-gray-50 rounded-lg p-3">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium text-gray-700">
                          {comment.user_name || comment.author || '用户'}
                        </span>
                        <span className="text-xs text-gray-400">
                          {comment.created_at ? dayjs(comment.created_at).format('YYYY-MM-DD HH:mm') : ''}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600">{comment.content}</p>
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && commentText.trim()) {
                      commentMutation.mutate({ id: selectedBug.id, content: commentText })
                    }
                  }}
                  placeholder="添加评论..."
                  className="input-field flex-1"
                />
                <button
                  onClick={() => commentMutation.mutate({ id: selectedBug.id, content: commentText })}
                  disabled={!commentText.trim() || commentMutation.isPending}
                  className="btn-primary"
                >
                  发送
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
