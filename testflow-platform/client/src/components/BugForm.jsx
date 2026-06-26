import { useState } from 'react'

const defaultForm = {
  title: '',
  severity: 'normal',
  priority: 'medium',
  assignee_id: '',
  description: '',
  case_id: '',
}

const SEVERITY_OPTIONS = [
  { value: 'fatal', label: '致命' },
  { value: 'severe', label: '严重' },
  { value: 'normal', label: '一般' },
  { value: 'tip', label: '提示' },
]

const PRIORITY_OPTIONS = [
  { value: 'high', label: '高' },
  { value: 'medium', label: '中' },
  { value: 'low', label: '低' },
]

export default function BugForm({ initial = {}, onSubmit, onCancel, loading, prefillCase }) {
  const [form, setForm] = useState({
    ...defaultForm,
    ...initial,
    title: prefillCase?.title ? `[BUG] ${prefillCase.title}` : (initial.title || ''),
    case_id: initial.case_id || prefillCase?.case_id || '',
    description: initial.description || prefillCase?.expected_result || '',
  })

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const data = {
      title: form.title,
      severity: form.severity,
      priority: form.priority,
      assignee_id: form.assignee_id || undefined,
      description: form.description,
      case_id: form.case_id || undefined,
      iteration_id: prefillCase?.iteration_id || undefined,
    }
    onSubmit(data)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">标题 *</label>
        <input
          type="text"
          value={form.title}
          onChange={(e) => handleChange('title', e.target.value)}
          className="input-field"
          placeholder="输入缺陷标题"
          required
        />
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">严重程度</label>
          <select value={form.severity} onChange={(e) => handleChange('severity', e.target.value)} className="select-field">
            {SEVERITY_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">优先级</label>
          <select value={form.priority} onChange={(e) => handleChange('priority', e.target.value)} className="select-field">
            {PRIORITY_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">经办人ID</label>
          <input
            type="text"
            value={form.assignee_id}
            onChange={(e) => handleChange('assignee_id', e.target.value)}
            className="input-field"
            placeholder="用户ID"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">关联用例ID</label>
        <input
          type="text"
          value={form.case_id}
          onChange={(e) => handleChange('case_id', e.target.value)}
          className="input-field"
          placeholder="关联的测试用例ID（可选）"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">详细描述</label>
        <textarea
          value={form.description}
          onChange={(e) => handleChange('description', e.target.value)}
          className="input-field"
          rows={3}
          placeholder="描述缺陷详情"
        />
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
        <button type="button" onClick={onCancel} className="btn-secondary" disabled={loading}>
          取消
        </button>
        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? '提交中...' : initial.id ? '保存修改' : '创建缺陷'}
        </button>
      </div>
    </form>
  )
}
