import { useState } from 'react'

export default function IterationForm({ initial = {}, onSubmit, onCancel, loading }) {
  const [form, setForm] = useState({
    name: initial.name || '',
    version: initial.version || '',
    start_date: initial.start_date || initial.startDate || '',
    end_date: initial.end_date || initial.endDate || '',
    description: initial.description || '',
  })

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    onSubmit({
      name: form.name,
      version: form.version || undefined,
      start_date: form.start_date || undefined,
      end_date: form.end_date || undefined,
      description: form.description || undefined,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">迭代名称 *</label>
          <input
            type="text"
            value={form.name}
            onChange={(e) => handleChange('name', e.target.value)}
            className="input-field"
            placeholder="例如: Sprint 1"
            required
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">版本号</label>
          <input
            type="text"
            value={form.version}
            onChange={(e) => handleChange('version', e.target.value)}
            className="input-field"
            placeholder="例如: v1.0.0"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">开始日期</label>
          <input
            type="date"
            value={form.start_date}
            onChange={(e) => handleChange('start_date', e.target.value)}
            className="input-field"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">结束日期</label>
          <input
            type="date"
            value={form.end_date}
            onChange={(e) => handleChange('end_date', e.target.value)}
            className="input-field"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">描述</label>
        <textarea
          value={form.description}
          onChange={(e) => handleChange('description', e.target.value)}
          className="input-field"
          rows={3}
          placeholder="输入迭代描述"
        />
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
        <button type="button" onClick={onCancel} className="btn-secondary" disabled={loading}>
          取消
        </button>
        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? '提交中...' : initial.id ? '保存修改' : '创建迭代'}
        </button>
      </div>
    </form>
  )
}
