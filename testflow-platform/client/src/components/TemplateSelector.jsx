import React, { useState, useEffect } from 'react'
import { templateAPI } from '../api'
import { useNavigate } from 'react-router-dom'

const TYPE_CONFIG = {
  system: { label: '基础角色', icon: '🤖' },
  dimension_analysis: { label: '维度分析', icon: '🔍' },
  round_generation: { label: '分轮生成', icon: '🔄' },
  self_review: { label: 'AI 自审', icon: '✅' },
  supplement: { label: '补充场景', icon: '➕' },
}

const TYPE_ORDER = ['system', 'dimension_analysis', 'round_generation', 'self_review', 'supplement']

export default function TemplateSelector({ projectId, value, onChange }) {
  const [templates, setTemplates] = useState([])
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    if (!projectId) return
    setLoading(true)
    templateAPI.list(projectId)
      .then(res => setTemplates(res.data.data || []))
      .catch(() => setTemplates([]))
      .finally(() => setLoading(false))
  }, [projectId])

  const getTemplatesByType = (type) => {
    return templates.filter(t => t.type === type)
  }

  const selectedId = value || {}

  const handleChange = (type, templateId) => {
    const newVal = { ...selectedId }
    if (templateId) {
      newVal[type] = parseInt(templateId)
    } else {
      delete newVal[type]
    }
    onChange(newVal)
  }

  const handleReset = () => {
    onChange({})
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-4">
        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-indigo-500"></div>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {TYPE_ORDER.map(type => {
        const typeTemplates = getTemplatesByType(type)
        const cfg = TYPE_CONFIG[type]
        const currentId = selectedId[type] || ''
        const defaultTemplate = typeTemplates.find(t => t.is_default) || typeTemplates[0]

        return (
          <div key={type} className="flex items-center gap-2">
            <span className="text-xs w-20 text-gray-500 flex-shrink-0">
              {cfg.icon} {cfg.label}
            </span>
            <select
              value={currentId}
              onChange={(e) => handleChange(type, e.target.value || null)}
              className={`flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 ${
                !currentId && defaultTemplate ? 'text-gray-400' : ''
              }`}
            >
              <option value="">默认</option>
              {typeTemplates.map(tpl => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.project_id === 0 ? '📦 ' : '📝 '}
                  {tpl.name}{tpl.is_default ? ' ⭐' : ''}
                </option>
              ))}
            </select>
          </div>
        )
      })}

      <div className="flex items-center justify-between pt-2 border-t border-gray-100">
        <button
          onClick={handleReset}
          className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
        >
          重置为默认
        </button>
        <button
          onClick={() => navigate(`/projects/${projectId}/ai/templates`)}
          className="text-xs text-indigo-600 hover:text-indigo-700 font-medium transition-colors"
        >
          + 管理模板 →
        </button>
      </div>
    </div>
  )
}
