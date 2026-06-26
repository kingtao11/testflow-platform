import { useState } from 'react'
import StepEditor from './StepEditor'
import { useQuery } from '@tanstack/react-query'
import { suiteAPI } from '../api'

export default function CaseForm({ initial = {}, suites = [], onSubmit, onCancel, loading }) {
  const projectId = window.location.pathname.split('/')[2] || '1'

  const { data: suitesData } = useQuery({
    queryKey: ['suites', projectId],
    queryFn: () => suiteAPI.list(projectId),
  })

  const allSuites = suites.length > 0 ? suites : (suitesData?.data?.data || suitesData?.data || [])

  // Flatten suite tree for dropdown
  const flatSuites = []
  const flattenSuites = (items, depth = 0) => {
    items.forEach(s => {
      flatSuites.push({ id: s.id, name: `${'　'.repeat(depth)}${s.name}` })
      if (s.children?.length) flattenSuites(s.children, depth + 1)
    })
  }
  flattenSuites(allSuites)

  const [form, setForm] = useState({
    title: initial.title || '',
    suite_id: initial.suite_id || initial.suiteId || '',
    priority: initial.priority || 'P2',
    precondition: initial.precondition || '',
    steps: Array.isArray(initial.steps) ? initial.steps : (typeof initial.steps === 'string' ? JSON.parse(initial.steps || '[]') : []),
    expected_result: initial.expected_result || initial.expectedResult || '',
    tags: Array.isArray(initial.tags) ? initial.tags : (typeof initial.tags === 'string' ? initial.tags.split(',').filter(Boolean) : []),
  })

  const [tagInput, setTagInput] = useState('')

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const addTag = () => {
    const tag = tagInput.trim()
    if (tag && !form.tags.includes(tag)) {
      handleChange('tags', [...form.tags, tag])
    }
    setTagInput('')
  }

  const removeTag = (tag) => {
    handleChange('tags', form.tags.filter((t) => t !== tag))
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const data = {
      title: form.title,
      suite_id: form.suite_id || undefined,
      priority: form.priority,
      precondition: form.precondition,
      steps: JSON.stringify(form.steps),
      expected_result: form.expected_result,
      tags: form.tags.join(','),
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
          placeholder="输入测试用例标题"
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">所属套件</label>
          <select
            value={form.suite_id}
            onChange={(e) => handleChange('suite_id', e.target.value)}
            className="select-field"
          >
            <option value="">-- 无 --</option>
            {flatSuites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">优先级</label>
          <select
            value={form.priority}
            onChange={(e) => handleChange('priority', e.target.value)}
            className="select-field"
          >
            <option value="P0">P0 - 最高</option>
            <option value="P1">P1 - 高</option>
            <option value="P2">P2 - 中</option>
            <option value="P3">P3 - 低</option>
            <option value="P4">P4 - 最低</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">前置条件</label>
        <textarea
          value={form.precondition}
          onChange={(e) => handleChange('precondition', e.target.value)}
          className="input-field"
          rows={2}
          placeholder="输入前置条件"
        />
      </div>

      <StepEditor
        value={form.steps}
        onChange={(v) => handleChange('steps', v)}
      />

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">预期结果</label>
        <textarea
          value={form.expected_result}
          onChange={(e) => handleChange('expected_result', e.target.value)}
          className="input-field"
          rows={2}
          placeholder="输入预期结果"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">标签</label>
        <div className="flex gap-2 mb-2 flex-wrap">
          {form.tags.map((tag) => (
            <span key={tag} className="inline-flex items-center gap-1 px-2 py-1 bg-indigo-50 text-indigo-700 rounded-md text-xs">
              {tag}
              <button type="button" onClick={() => removeTag(tag)} className="hover:text-red-500">&times;</button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag() } }}
            className="input-field flex-1"
            placeholder="输入标签后按回车"
          />
          <button type="button" onClick={addTag} className="btn-secondary">添加</button>
        </div>
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
        <button type="button" onClick={onCancel} className="btn-secondary" disabled={loading}>
          取消
        </button>
        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? '提交中...' : initial.id ? '保存修改' : '创建用例'}
        </button>
      </div>
    </form>
  )
}
