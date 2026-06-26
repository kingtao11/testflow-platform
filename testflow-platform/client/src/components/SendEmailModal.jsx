import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { reportAPI, userAPI } from '../api'
import { useToast } from '../context/ToastContext'
import Modal from './Modal'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function SendEmailModal({ isOpen, onClose, report, projectId }) {
  const toast = useToast()
  const queryClient = useQueryClient()

  // State
  const [subject, setSubject] = useState('')
  const [customNote, setCustomNote] = useState('')
  const [selectedMembers, setSelectedMembers] = useState([])
  const [externalEmails, setExternalEmails] = useState([])
  const [newEmail, setNewEmail] = useState('')
  const [newEmailError, setNewEmailError] = useState('')
  const [previewHtml, setPreviewHtml] = useState('')
  const [previewMode, setPreviewMode] = useState('full') // 'full' | 'simple'

  // Load project members
  const { data: usersData } = useQuery({
    queryKey: ['project-users', projectId],
    queryFn: () => userAPI.list(projectId),
    enabled: isOpen,
  })

  // Load email preview
  const { data: previewData } = useQuery({
    queryKey: ['email-preview', report?.id],
    queryFn: () => reportAPI.emailPreview(report.id, { custom_note: customNote, include_charts: previewMode === 'full' }),
    enabled: isOpen && !!report?.id,
  })

  // Send email mutation
  const sendMutation = useMutation({
    mutationFn: (data) => reportAPI.sendEmail(report.id, data),
    onSuccess: () => {
      toast.success('邮件发送成功')
      queryClient.invalidateQueries(['email-logs', report?.id])
      onClose()
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || '邮件发送失败')
    },
  })

  // Initialize default subject and member selection
  useEffect(() => {
    if (isOpen && report) {
      const iterName = report.iteration?.name || report.iteration_name || '未知迭代'
      const iterVersion = report.iteration?.version || report.version || ''
      setSubject(`[迭代测试报告] ${iterName}${iterVersion ? ' - ' + iterVersion : ''}`)
      setCustomNote('')
      setSelectedMembers([])
      setExternalEmails([])
      setNewEmail('')
      setNewEmailError('')
      setPreviewMode('full')
    }
  }, [isOpen, report])

  // Update preview HTML when data arrives
  useEffect(() => {
    if (previewData?.data?.data?.html) {
      setPreviewHtml(previewData.data.data.html)
    }
  }, [previewData])

  const users = usersData?.data?.data || usersData?.data || []
  // Filter out users without email
  const usersWithEmail = users.filter(u => u.email)
  const usersWithoutEmail = users.filter(u => !u.email)

  // Collect all recipients
  const allRecipients = [
    ...usersWithEmail.filter(u => selectedMembers.includes(u.id)).map(u => u.email),
    ...externalEmails,
  ]

  // Check if an email already exists in members or external list
  const isDuplicateEmail = (email) => {
    const lower = email.toLowerCase()
    return usersWithEmail.some(u => u.email.toLowerCase() === lower) ||
           externalEmails.some(e => e.toLowerCase() === lower)
  }

  // Handle member checkbox
  const toggleMember = (userId) => {
    setSelectedMembers(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    )
  }

  // Select all members with email
  const selectAllWithEmail = () => {
    setSelectedMembers(usersWithEmail.map(u => u.id))
  }

  // Add external email
  const addExternalEmail = () => {
    const trimmed = newEmail.trim()
    if (!trimmed) return
    if (!EMAIL_REGEX.test(trimmed)) {
      setNewEmailError('请输入有效邮箱格式')
      return
    }
    if (isDuplicateEmail(trimmed)) {
      setNewEmailError('该邮箱已存在于收件人列表中')
      return
    }
    setExternalEmails(prev => [...prev, trimmed])
    setNewEmail('')
    setNewEmailError('')
  }

  // Remove external email
  const removeExternalEmail = (email) => {
    setExternalEmails(prev => prev.filter(e => e !== email))
  }

  // Handle send
  const handleSend = () => {
    if (!subject.trim()) {
      toast.warning('请输入邮件主题')
      return
    }
    if (allRecipients.length === 0) {
      toast.warning('请选择至少一位收件人')
      return
    }
    sendMutation.mutate({
      recipients: allRecipients,
      subject: subject.trim(),
      custom_note: customNote.trim() || null,
      include_charts: previewMode === 'full',
    })
  }

  if (!report) return null

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="发送测试报告邮件"
      size="xl"
      footer={
        <>
          <button onClick={onClose} className="btn-secondary">取消</button>
          <button
            onClick={handleSend}
            disabled={sendMutation.isPending || allRecipients.length === 0}
            className="btn-primary inline-flex items-center gap-1.5"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            {sendMutation.isPending ? '发送中...' : '发送'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Subject */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">邮件主题</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="input-field"
            placeholder="[迭代测试报告] Sprint 12 - v1.2.0"
          />
        </div>

        {/* Recipients */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">收件人</label>

          {/* Project members */}
          <div className="border border-gray-200 rounded-lg p-4 mb-3">
            <p className="text-xs text-gray-500 uppercase font-medium mb-3">项目成员</p>

            {usersWithEmail.length === 0 && usersWithoutEmail.length === 0 ? (
              <p className="text-sm text-gray-400 py-2">暂无项目成员</p>
            ) : (
              <div className="space-y-2">
                {usersWithEmail.map(u => (
                  <label key={u.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedMembers.includes(u.id)}
                      onChange={() => toggleMember(u.id)}
                      className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-sm font-medium text-gray-900">{u.display_name}</span>
                    <span className="text-sm text-gray-500">({u.email})</span>
                    <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">{u.role}</span>
                  </label>
                ))}

                {usersWithoutEmail.map(u => (
                  <div key={u.id} className="flex items-center gap-2 opacity-40 cursor-not-allowed">
                    <input
                      type="checkbox"
                      disabled
                      className="w-4 h-4 rounded border-gray-300"
                    />
                    <span className="text-sm font-medium text-gray-900">{u.display_name}</span>
                    <span className="text-sm text-gray-500">(未设置邮箱)</span>
                    <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">{u.role}</span>
                  </div>
                ))}
              </div>
            )}

            {usersWithEmail.length > 0 && (
              <button
                onClick={selectAllWithEmail}
                className="btn-secondary btn-xs mt-3"
              >
                全选有邮箱成员
              </button>
            )}
          </div>

          {/* External emails */}
          <div className="border border-gray-200 rounded-lg p-4">
            <p className="text-xs text-gray-500 uppercase font-medium mb-3">外部邮箱</p>

            {externalEmails.length > 0 && (
              <div className="space-y-1.5 mb-3">
                {externalEmails.map(email => (
                  <div key={email} className="flex items-center gap-2">
                    <span className="text-sm text-gray-700">{email}</span>
                    <button
                      onClick={() => removeExternalEmail(email)}
                      className="text-xs text-red-500 hover:text-red-700 ml-auto"
                    >
                      删除
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newEmail}
                onChange={(e) => { setNewEmail(e.target.value); setNewEmailError('') }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addExternalEmail() } }}
                className="input-field flex-1"
                placeholder="输入邮箱地址"
              />
              <button onClick={addExternalEmail} className="btn-secondary btn-xs whitespace-nowrap">
                + 添加
              </button>
            </div>
            {newEmailError && <p className="text-xs text-red-500 mt-1">{newEmailError}</p>}
          </div>

          {/* Recipient count */}
          <p className="text-sm text-indigo-600 mt-2">
            已选择 {allRecipients.length} 位收件人
          </p>
        </div>

        {/* Custom Note */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">附言（可选）</label>
          <textarea
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            className="input-field"
            rows={3}
            placeholder="添加附言，如注意事项..."
          />
        </div>

        {/* Preview */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-sm font-medium text-gray-700">邮件预览</label>
            <div className="flex gap-1">
              <button
                onClick={() => setPreviewMode('simple')}
                className={`btn-xs ${previewMode === 'simple' ? 'btn-primary' : 'btn-secondary'}`}
              >
                简洁模式
              </button>
              <button
                onClick={() => setPreviewMode('full')}
                className={`btn-xs ${previewMode === 'full' ? 'btn-primary' : 'btn-secondary'}`}
              >
                完整模式
              </button>
            </div>
          </div>

          <div
            className="max-h-[320px] overflow-y-auto bg-gray-50 border border-gray-200 rounded-lg p-4"
          >
            {previewMode === 'simple' ? (
              <div className="text-sm text-gray-600 space-y-2">
                <p className="font-medium text-gray-900">迭代测试报告</p>
                <p>{report.iteration?.name || report.iteration_name || '未知迭代'}{report.iteration?.version ? ' · ' + report.iteration.version : ''}</p>
                <hr className="border-gray-200 my-2" />
                <p>总数 {report.statistics?.execution?.total_cases || 0} | 通过 {report.statistics?.execution?.passed || 0} | 失败 {report.statistics?.execution?.failed || 0} | 阻塞 {report.statistics?.execution?.blocked || 0}</p>
                <p>通过率：{report.statistics?.pass_rate || 0}%</p>
                <hr className="border-gray-200 my-2" />
                <p>Bug总数 {report.statistics?.bugs?.total_bugs || 0} | 致命 {report.statistics?.bugs?.by_severity?.fatal || 0} | 严重 {report.statistics?.bugs?.by_severity?.severe || 0} | 一般 {report.statistics?.bugs?.by_severity?.normal || 0}</p>
                <hr className="border-gray-200 my-2" />
                {report.conclusion && <p>结论：{report.conclusion}</p>}
                {customNote && <p>附言：{customNote}</p>}
              </div>
            ) : (
              previewHtml ? (
                <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
              ) : (
                <p className="text-sm text-gray-400 text-center py-8">加载预览中...</p>
              )
            )}
          </div>
          <p className="text-xs text-gray-400 mt-1">实际邮件效果可能因客户端不同略有差异</p>
        </div>
      </div>
    </Modal>
  )
}
