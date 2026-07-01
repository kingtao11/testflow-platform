import React, { useState, useEffect } from 'react'
import { templateAPI } from '../api'

const TYPE_CONFIG = {
  system: { label: '基础角色（System Prompt）', icon: '🤖' },
  dimension_analysis: { label: '维度分析', icon: '🔍' },
  round_generation: { label: '分轮生成（Round Generation）', icon: '🔄' },
  self_review: { label: 'AI 自审', icon: '✅' },
  supplement: { label: '补充场景', icon: '➕' },
}

// Variable definitions with descriptions and availability by type
const ALL_VARIABLES = {
  project_name: { label: '项目名称', example: '"电商后台管理系统"', types: ['system', 'dimension_analysis', 'round_generation', 'supplement'] },
  suite_name: { label: '测试套件名称', example: '"用户模块/登录功能"', types: ['system', 'dimension_analysis', 'round_generation', 'supplement'] },
  description: { label: '功能描述', example: '"用户注册功能..."', types: ['dimension_analysis', 'round_generation'] },
  dimensions: { label: '测试维度（key列表）', example: 'functional, boundary', types: ['system', 'dimension_analysis', 'round_generation', 'supplement'] },
  dimension_labels: { label: '维度中文标签', example: '"功能验证、边界值"', types: ['round_generation', 'supplement'] },
  uncovered_scenarios: { label: '未覆盖场景列表', example: '场景描述文本...', types: ['round_generation'] },
  existing_titles: { label: '已有用例标题列表', example: '标题文本...', types: ['round_generation'] },
  existing_cases: { label: '已有用例详情', example: '用例摘要文本...', types: ['supplement'] },
  round: { label: '当前轮次', example: '1, 2, 3...', types: ['round_generation'] },
  batch_size: { label: '每轮生成数量', example: '8', types: ['round_generation'] },
  max_count: { label: '最大补充数量', example: '5', types: ['supplement'] },
  priority_hint: { label: '优先级偏好', example: '"mixed"', types: ['system', 'round_generation'] },
  kb_context: { label: '知识库检索结果', example: '自动从KB检索', types: ['system', 'dimension_analysis', 'round_generation', 'supplement'], special: true },
  case_list: { label: '待审查用例列表', example: '编号+详情', types: ['self_review'] },
}

export default function TemplateEditor({ projectId, template, onClose }) {
  const isNew = !template.id
  const [name, setName] = useState(template.name || '')
  const [description, setDescription] = useState(template.description || '')
  const [type, setType] = useState(template.type || 'system')
  const [content, setContent] = useState(template.content || '')
  const [isDefault, setIsDefault] = useState(template.is_default === 1)
  const [saving, setSaving] = useState(false)
  const [preview, setPreview] = useState('')
  const [showPreview, setShowPreview] = useState(false)
  const [error, setError] = useState('')
  const isSystem = template.project_id === 0

  // Filter variables by selected type
  const availableVars = Object.entries(ALL_VARIABLES)
    .filter(([, cfg]) => cfg.types.includes(type))
    .map(([key, cfg]) => ({ key, ...cfg }))

  // Update preview when content changes
  useEffect(() => {
    updatePreview()
  }, [content, type])

  const updatePreview = async () => {
    if (!content.trim()) {
      setPreview('')
      return
    }
    try {
      const res = await templateAPI.preview(projectId, { content, variables: getSampleVars() })
      setPreview(res.data.data?.rendered || '')
    } catch {
      // Local fallback
      setPreview(content.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        const sample = getSampleVars()[key]
        return sample || `【{{${key}}}】`
      }))
    }
  }

  const getSampleVars = () => ({
    project_name: '【示例】演示项目',
    suite_name: '【示例】用户模块',
    description: '【示例】用户注册功能',
    dimensions: 'functional, boundary',
    dimension_labels: '功能验证、边界值',
    uncovered_scenarios: '【示例】密码校验、格式验证',
    existing_titles: '【示例】用户注册-正常流程',
    existing_cases: '【示例】已有用例详情...',
    round: '1',
    batch_size: '8',
    max_count: '5',
    priority_hint: 'mixed',
    kb_context: '【此处为知识库检索结果】',
    case_list: '1. [functional] 测试用例\n   步骤: ...\n   预期: ...',
  })

  const handleInsertVar = (varName) => {
    const textarea = document.getElementById('template-content-editor')
    if (!textarea) return

    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const varText = `{{${varName}}}`
    const newContent = content.slice(0, start) + varText + content.slice(end)
    setContent(newContent)

    // Restore cursor position
    setTimeout(() => {
      textarea.focus()
      const newPos = start + varText.length
      textarea.setSelectionRange(newPos, newPos)
    }, 0)
  }

  const handleSave = async () => {
    setError('')
    if (!name.trim()) {
      setError('模板名称不能为空')
      return
    }
    if (!content.trim()) {
      setError('模板内容不能为空')
      return
    }

    setSaving(true)
    try {
      const data = { name: name.trim(), description: description.trim(), type, content: content.trim(), is_default: isDefault }
      if (isNew) {
        await templateAPI.create(projectId, data)
      } else {
        await templateAPI.update(projectId, template.id, data)
      }
      onClose(true)
    } catch (e) {
      setError('保存失败: ' + (e.response?.data?.error || e.message))
    }
    setSaving(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-10 overflow-y-auto">
      <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={() => onClose(false)}></div>
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 rounded-t-2xl z-10">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-900">
              {isSystem ? '查看系统模板' : (isNew ? '新建 Prompt 模板' : '编辑 Prompt 模板')}
            </h2>
            <button
              onClick={() => onClose(false)}
              className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
            >
              ×
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
              {error}
            </div>
          )}

          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">模板名称</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isSystem}
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm disabled:bg-gray-50 disabled:text-gray-500"
              placeholder="例如：金融支付专项"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">模板说明</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSystem}
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm disabled:bg-gray-50 disabled:text-gray-500"
              placeholder="简要描述模板的适用场景"
            />
          </div>

          {/* Type */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">模板类型</label>
            <div className="flex flex-wrap gap-2">
              {Object.entries(TYPE_CONFIG).map(([key, cfg]) => (
                <button
                  key={key}
                  onClick={() => !isSystem && setType(key)}
                  disabled={isSystem}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                    type === key
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  } ${isSystem ? 'opacity-75' : ''}`}
                >
                  {cfg.icon} {cfg.label}
                </button>
              ))}
            </div>
          </div>

          {/* Variable Tags */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              可用变量（点击插入光标位置）
            </label>
            <div className="flex flex-wrap gap-1.5 bg-gray-50 rounded-lg p-3">
              {availableVars.map(v => (
                <button
                  key={v.key}
                  onClick={() => handleInsertVar(v.key)}
                  title={`${v.label} · 示例：${v.example}`}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all hover:scale-105 ${
                    v.special
                      ? 'bg-green-100 text-green-700 hover:bg-green-200'
                      : 'bg-blue-100 text-blue-700 hover:bg-blue-200'
                  }`}
                >
                  {`{{${v.key}}}`}
                  <span className="ml-1 opacity-50">{v.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Template Content Editor */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">模板内容</label>
            <textarea
              id="template-content-editor"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              disabled={isSystem}
              rows={12}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm font-mono disabled:bg-gray-50 disabled:text-gray-500 resize-y"
              style={{ fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace" }}
              placeholder={`在此编写 Prompt 模板...\n\n使用 {{变量名}} 插入动态内容\n使用 {{kb_context}} 插入知识库检索结果`}
            />
          </div>

          {/* Set as default */}
          {!isSystem && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-sm text-gray-700">设为此类型默认模板</span>
            </label>
          )}

          {/* Preview Toggle */}
          <div>
            <button
              onClick={() => setShowPreview(!showPreview)}
              className="flex items-center gap-2 text-sm text-indigo-600 hover:text-indigo-700 font-medium"
            >
              {showPreview ? '📋 收起预览' : '📋 展开预览（示例数据填充）'}
            </button>
            {showPreview && preview && (
              <div className="mt-3 p-4 bg-gray-50 rounded-xl border border-gray-200">
                <div className="text-xs text-gray-400 mb-2 font-medium">预览效果</div>
                <pre className="text-sm text-gray-700 whitespace-pre-wrap font-mono leading-relaxed"
                  style={{ fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace" }}>
                  {preview}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-4 rounded-b-2xl flex items-center justify-between">
          <div className="text-xs text-gray-400">
            {isSystem ? '系统模板仅供查看，不可修改' : ''}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => onClose(false)}
              className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
            >
              取消
            </button>
            {!isSystem && (
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-6 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
              >
                {saving ? '保存中...' : '保存模板'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
