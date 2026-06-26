import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { iterationAPI, reportAPI } from '../api'
import { useToast } from '../context/ToastContext'
import { ExecutionDonutChart, BugSeverityBarChart, BugPriorityBarChart } from '../components/ReportCharts'
import Modal from '../components/Modal'
import SendEmailModal from '../components/SendEmailModal'
import dayjs from 'dayjs'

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

function buildExecutionStats(statistics) {
  if (!statistics || !statistics.execution) return []
  const exec = statistics.execution
  return [
    { status: 'passed', count: exec.passed || 0 },
    { status: 'failed', count: exec.failed || 0 },
    { status: 'blocked', count: exec.blocked || 0 },
    { status: 'skipped', count: exec.skipped || 0 },
    { status: 'not_executed', count: exec.not_executed || 0 },
  ]
}

function buildSeverityStats(statistics) {
  if (!statistics || !statistics.bugs) return []
  const bugs = statistics.bugs
  // Support both flat format (fatal: 1, severe: 2...) and nested format (by_severity: {...})
  const bySeverity = bugs.by_severity || bugs.severity || {}
  const severityKeys = ['fatal', 'severe', 'normal', 'tip']
  // If bySeverity is empty, try to build from flat fields
  const result = Object.keys(bySeverity).length > 0
    ? Object.entries(bySeverity).map(([key, count]) => ({ severity: key, count, label: severityLabels[key] || key }))
    : severityKeys.filter(k => bugs[k] > 0).map(k => ({ severity: k, count: bugs[k], label: severityLabels[k] || k }))
  return result
}

function buildPriorityStats(statistics) {
  if (!statistics || !statistics.bugs) return []
  const bugs = statistics.bugs
  // Support both flat format (high: 1, medium: 2...) and nested format (by_priority: {...})
  const byPriority = bugs.by_priority || bugs.priority || {}
  const priorityKeys = ['high', 'medium', 'low']
  const result = Object.keys(byPriority).length > 0
    ? Object.entries(byPriority).map(([key, count]) => ({ priority: key, count, label: priorityLabels[key] || key }))
    : priorityKeys.filter(k => bugs[k] > 0).map(k => ({ priority: k, count: bugs[k], label: priorityLabels[k] || k }))
  return result
}

export default function Reports() {
  const { projectId = '1' } = useParams()
  const queryClient = useQueryClient()
  const toast = useToast()

  const [selectedIterationId, setSelectedIterationId] = useState('')
  const [report, setReport] = useState(null)
  const [editConclusion, setEditConclusion] = useState('')
  const [showEditConclusion, setShowEditConclusion] = useState(false)
  const [showSendEmail, setShowSendEmail] = useState(false)

  const { data: iterationsData } = useQuery({
    queryKey: ['iterations-list', projectId],
    queryFn: () => iterationAPI.list(projectId),
  })

  const { data: reportsData } = useQuery({
    queryKey: ['reports', projectId],
    queryFn: () => reportAPI.list(projectId),
  })

  const iterations = iterationsData?.data?.data || iterationsData?.data || []
  const existingReports = reportsData?.data?.data || reportsData?.data || []

  const generateMutation = useMutation({
    mutationFn: () => reportAPI.generate(projectId, { iteration_id: selectedIterationId }),
    onSuccess: (res) => {
      const data = res.data?.data || res.data
      setReport(data)
      queryClient.invalidateQueries(['reports'])
      toast.success('报告生成成功')
    },
    onError: (err) => toast.error(err.response?.data?.message || '生成失败'),
  })

  const updateConclusionMutation = useMutation({
    mutationFn: (data) => reportAPI.update(report.id, data),
    onSuccess: (res) => {
      const updated = res.data?.data || res.data
      setReport(updated)
      setShowEditConclusion(false)
      queryClient.invalidateQueries(['reports'])
      toast.success('结论已更新')
    },
    onError: (err) => toast.error(err.response?.data?.message || '更新失败'),
  })

  const handleGenerate = () => {
    if (!selectedIterationId) {
      toast.warning('请选择迭代')
      return
    }
    generateMutation.mutate()
  }

  const handleLoadReport = async (reportId) => {
    try {
      const res = await reportAPI.get(reportId)
      setReport(res.data?.data || res.data)
    } catch (err) {
      toast.error('加载报告失败')
    }
  }

  // Derive chart data from report statistics
  const executionStats = report?.statistics ? buildExecutionStats(report.statistics) : []
  const severityStats = report?.statistics ? buildSeverityStats(report.statistics) : []
  const priorityStats = report?.statistics ? buildPriorityStats(report.statistics) : []
  const passRate = report?.statistics?.pass_rate

  // Email logs for current report
  const { data: emailLogsData } = useQuery({
    queryKey: ['email-logs', report?.id],
    queryFn: () => reportAPI.getEmailLogs(report.id),
    enabled: !!report?.id,
  })
  const emailLogs = emailLogsData?.data?.data || emailLogsData?.data || []

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-gray-900">测试报告</h1>
      </div>

      {/* Generation Controls */}
      <div className="card p-6">
        <div className="flex items-end gap-4">
          <div className="flex-1 max-w-xs">
            <label className="block text-sm font-medium text-gray-700 mb-1">选择迭代</label>
            <select
              value={selectedIterationId}
              onChange={(e) => setSelectedIterationId(e.target.value)}
              className="select-field"
            >
              <option value="">-- 请选择迭代 --</option>
              {iterations.map((iter) => (
                <option key={iter.id} value={iter.id}>
                  {iter.name} {iter.version ? `(${iter.version})` : ''}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={handleGenerate}
            disabled={!selectedIterationId || generateMutation.isPending}
            className="btn-primary"
          >
            {generateMutation.isPending ? '生成中...' : '生成报告'}
          </button>
        </div>

        {/* Existing Reports */}
        {existingReports.length > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-200">
            <h3 className="text-sm font-medium text-gray-700 mb-2">已有报告</h3>
            <div className="flex gap-2 flex-wrap">
              {existingReports.map((r) => (
                <button
                  key={r.id}
                  onClick={() => handleLoadReport(r.id)}
                  className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                    report?.id === r.id
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                      : 'border-gray-200 hover:border-indigo-200 text-gray-600'
                  }`}
                >
                  {r.iteration?.name || r.iteration_name || `报告 #${r.id}`}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Report Content */}
      {report ? (
        <div className="space-y-6">
          {/* Basic Info */}
          <div className="card p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">基本信息</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-sm text-gray-500">迭代名称</p>
                <p className="text-sm font-medium text-gray-900">{report.iteration?.name || report.iteration_name || '-'}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">开始日期</p>
                <p className="text-sm font-medium text-gray-900">
                  {report.iteration?.start_date ? dayjs(report.iteration.start_date).format('YYYY-MM-DD') : '-'}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">结束日期</p>
                <p className="text-sm font-medium text-gray-900">
                  {report.iteration?.end_date ? dayjs(report.iteration.end_date).format('YYYY-MM-DD') : '-'}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500">通过率</p>
                <p className="text-sm font-medium text-gray-900">
                  {passRate != null ? `${passRate}%` : '-'}
                </p>
              </div>
            </div>
          </div>

          {/* Execution Stats Chart */}
          {executionStats.length > 0 && (
            <div className="card p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">用例执行统计</h2>
              <div className="grid grid-cols-5 gap-4 mb-4">
                {executionStats.map((stat) => (
                  <div key={stat.status} className="text-center p-3 bg-gray-50 rounded-lg">
                    <p className="text-2xl font-bold text-gray-900">{stat.count}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      {stat.status === 'passed' ? '通过' :
                       stat.status === 'failed' ? '失败' :
                       stat.status === 'blocked' ? '阻塞' :
                       stat.status === 'skipped' ? '跳过' :
                       stat.status === 'not_executed' ? '未执行' : stat.status}
                    </p>
                  </div>
                ))}
              </div>
              <ExecutionDonutChart data={executionStats} />
            </div>
          )}

          {/* Bug Stats Charts */}
          {(severityStats.length > 0 || priorityStats.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {severityStats.length > 0 && (
                <div className="card p-6">
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">缺陷严重程度分布</h2>
                  <BugSeverityBarChart data={severityStats} />
                </div>
              )}
              {priorityStats.length > 0 && (
                <div className="card p-6">
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">缺陷优先级分布</h2>
                  <BugPriorityBarChart data={priorityStats} />
                </div>
              )}
            </div>
          )}

          {/* Conclusion */}
          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-900">测试结论</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowSendEmail(true)}
                  disabled={!report}
                  className="btn-secondary btn-sm inline-flex items-center gap-1.5"
                  title={!report ? '请先选择并生成报告' : '发送邮件'}
                >
                  <svg className="w-4.5 h-4.5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  发送邮件
                </button>
                <button
                  onClick={() => {
                    setEditConclusion(report.conclusion || '')
                    setShowEditConclusion(true)
                  }}
                  className="btn-secondary btn-sm"
                >
                  编辑
                </button>
              </div>
            </div>
            <div className="text-sm text-gray-600 bg-gray-50 rounded-lg p-4 whitespace-pre-wrap min-h-[60px]">
              {report.conclusion || '暂无结论'}
            </div>
          </div>

          {/* Email History */}
          {emailLogs.length > 0 && (
            <div className="card p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">邮件发送记录</h2>
              <div className="space-y-2">
                {emailLogs.map(log => (
                  <div key={log.id} className="flex items-center gap-4 py-2 border-b border-gray-100 last:border-0">
                    <span className="text-sm font-medium text-gray-900">{log.sender_name}</span>
                    <span className="text-sm text-gray-600">{(log.recipients || []).length}人</span>
                    <span className="text-sm text-gray-700 truncate max-w-[200px]">{log.subject}</span>
                    <span className="text-sm text-gray-500">
                      {log.sent_at ? dayjs(log.sent_at).format('MM-DD HH:mm') : '-'}
                    </span>
                    {log.status === 'sent' ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">已发送</span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700" title={log.error_message}>
                        发送失败
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="card p-12 text-center">
          <p className="text-gray-400">请选择迭代并生成报告</p>
        </div>
      )}

      {/* Edit Conclusion Modal */}
      <Modal
        isOpen={showEditConclusion}
        onClose={() => setShowEditConclusion(false)}
        title="编辑结论"
        size="md"
        footer={
          <>
            <button onClick={() => setShowEditConclusion(false)} className="btn-secondary">取消</button>
            <button
              onClick={() => updateConclusionMutation.mutate({ conclusion: editConclusion })}
              disabled={updateConclusionMutation.isPending}
              className="btn-primary"
            >
              {updateConclusionMutation.isPending ? '保存中...' : '保存'}
            </button>
          </>
        }
      >
        <textarea
          value={editConclusion}
          onChange={(e) => setEditConclusion(e.target.value)}
          className="input-field"
          rows={6}
          placeholder="输入测试结论..."
        />
      </Modal>

      {/* Send Email Modal */}
      <SendEmailModal
        isOpen={showSendEmail}
        onClose={() => setShowSendEmail(false)}
        report={report}
        projectId={projectId}
      />
    </div>
  )
}
