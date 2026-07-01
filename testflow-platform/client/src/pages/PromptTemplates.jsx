import React, { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { templateAPI } from '../api'
import TemplateEditor from '../components/TemplateEditor'

const TYPE_CONFIG = {
  system: { label: '基础角色', icon: '🤖', desc: 'System Prompt——角色设定与输出规范' },
  dimension_analysis: { label: '维度分析', icon: '🔍', desc: '分析功能覆盖维度和潜在测试场景' },
  round_generation: { label: '分轮生成', icon: '🔄', desc: '覆盖率驱动的分轮用例生成策略' },
  self_review: { label: 'AI 自审', icon: '✅', desc: 'AI 自我审查生成的用例质量' },
  supplement: { label: '补充场景', icon: '➕', desc: '分析遗漏场景生成补充用例' },
}

const TYPE_ORDER = ['system', 'dimension_analysis', 'round_generation', 'self_review', 'supplement']

export default function PromptTemplates() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const [templates, setTemplates] = useState([])
  const [activeType, setActiveType] = useState('system')
  const [loading, setLoading] = useState(true)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState(null)
  const [error, setError] = useState('')

  const fetchTemplates = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await templateAPI.list(projectId, { type: activeType })
      setTemplates(res.data.data || [])
    } catch (e) {
      setError('加载模板失败: ' + (e.response?.data?.error || e.message))
    }
    setLoading(false)
  }, [projectId, activeType])

  useEffect(() => {
    fetchTemplates()
  }, [fetchTemplates])

  const handleCreate = () => {
    setEditingTemplate({ type: activeType, project_id: parseInt(projectId) })
    setEditorOpen(true)
  }

  const handleEdit = (tpl) => {
    setEditingTemplate({ ...tpl })
    setEditorOpen(true)
  }

  const handleSetDefault = async (id) => {
    try {
      await templateAPI.setDefault(projectId, id)
      fetchTemplates()
    } catch (e) {
      alert('设置默认失败: ' + (e.response?.data?.error || e.message))
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('确定要删除这个模板吗？此操作不可撤销。')) return
    try {
      await templateAPI.delete(projectId, id)
      fetchTemplates()
    } catch (e) {
      alert('删除失败: ' + (e.response?.data?.error || e.message))
    }
  }

  const handleEditorClose = (saved) => {
    setEditorOpen(false)
    setEditingTemplate(null)
    if (saved) fetchTemplates()
  }

  const filteredTemplates = templates.filter(t => t.type === activeType)
  const activeConfig = TYPE_CONFIG[activeType]
  const projectTemplates = filteredTemplates.filter(t => t.project_id > 0)
  const systemTemplates = filteredTemplates.filter(t => t.project_id === 0)

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate(`/projects/${projectId}`)}
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              ← 返回
            </button>
            <div>
              <h1 className="text-xl font-bold text-gray-900">
                🤖 Prompt 模板管理
              </h1>
              <p className="text-sm text-gray-500 mt-0.5">
                管理 AI 生成测试用例的 Prompt 模板，支持系统预置和自定义模板
              </p>
            </div>
          </div>
          <button
            onClick={handleCreate}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-sm font-medium flex items-center gap-2"
          >
            + 新建模板
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Content */}
      <div className="flex gap-0 h-[calc(100vh-120px)]">
        {/* Left: Type Tabs */}
        <div className="w-56 bg-white border-r border-gray-200 p-3 flex-shrink-0 overflow-y-auto">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 px-2">
            模板类型
          </div>
          {TYPE_ORDER.map(type => {
            const cfg = TYPE_CONFIG[type]
            const count = templates.filter(t => t.type === type).length
            const isActive = activeType === type
            return (
              <button
                key={type}
                onClick={() => setActiveType(type)}
                className={`w-full text-left px-3 py-2.5 rounded-lg mb-1 transition-all ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 font-medium shadow-sm'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="text-lg">{cfg.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm truncate">{cfg.label}</div>
                    <div className="text-xs text-gray-400 mt-0.5">{count} 个模板</div>
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        {/* Right: Template List */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-3xl">
            {/* Type description */}
            <div className="mb-6 p-4 bg-indigo-50/50 rounded-xl border border-indigo-100">
              <div className="flex items-center gap-3">
                <span className="text-2xl">{activeConfig.icon}</span>
                <div>
                  <h3 className="font-semibold text-gray-900">{activeConfig.label}</h3>
                  <p className="text-sm text-gray-500">{activeConfig.desc}</p>
                </div>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
              </div>
            ) : filteredTemplates.length === 0 ? (
              <div className="text-center py-20 text-gray-400">
                <div className="text-4xl mb-3">📭</div>
                <p className="text-sm">暂无此类型的模板</p>
                <button
                  onClick={handleCreate}
                  className="mt-3 text-indigo-600 hover:text-indigo-700 text-sm font-medium"
                >
                  创建第一个模板 →
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {/* System templates */}
                {systemTemplates.length > 0 && (
                  <>
                    <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                      系统预置模板
                    </div>
                    {systemTemplates.map(tpl => (
                      <TemplateCard
                        key={tpl.id}
                        template={tpl}
                        isSystem
                        onEdit={() => handleEdit(tpl)}
                        onSetDefault={() => handleSetDefault(tpl.id)}
                      />
                    ))}
                  </>
                )}

                {/* Project templates */}
                {projectTemplates.length > 0 && (
                  <>
                    <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 mt-6">
                      自定义模板
                    </div>
                    {projectTemplates.map(tpl => (
                      <TemplateCard
                        key={tpl.id}
                        template={tpl}
                        onEdit={() => handleEdit(tpl)}
                        onSetDefault={() => handleSetDefault(tpl.id)}
                        onDelete={() => handleDelete(tpl.id)}
                      />
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Editor Modal */}
      {editorOpen && (
        <TemplateEditor
          projectId={projectId}
          template={editingTemplate}
          onClose={handleEditorClose}
        />
      )}
    </div>
  )
}

function TemplateCard({ template, isSystem, onEdit, onSetDefault, onDelete }) {
  const vars = (() => {
    try { return JSON.parse(template.variables || '[]') }
    catch { return [] }
  })()

  const truncatedContent = template.content?.slice(0, 200) || ''

  return (
    <div className={`bg-white rounded-xl border p-4 transition-all hover:shadow-md ${
      template.is_default
        ? 'border-indigo-300 ring-1 ring-indigo-200 bg-indigo-50/30'
        : 'border-gray-200'
    }`}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h4 className="font-semibold text-gray-900">
              {template.is_default && <span className="text-yellow-500 mr-1">⭐</span>}
              {template.name}
            </h4>
            {isSystem ? (
              <span className="px-2 py-0.5 bg-gray-100 text-gray-500 text-xs rounded-full font-medium">
                系统预置
              </span>
            ) : (
              <span className="px-2 py-0.5 bg-indigo-100 text-indigo-600 text-xs rounded-full font-medium">
                自定义
              </span>
            )}
            {template.is_default && (
              <span className="px-2 py-0.5 bg-yellow-100 text-yellow-700 text-xs rounded-full font-medium">
                当前默认
              </span>
            )}
          </div>
          <p className="text-sm text-gray-500 mb-2">{template.description}</p>
          <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-600 font-mono overflow-hidden">
            <div className="whitespace-pre-wrap line-clamp-2">
              {truncatedContent}{template.content?.length > 200 ? '...' : ''}
            </div>
          </div>
          {vars.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {vars.map(v => (
                <span
                  key={v}
                  className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    v === 'kb_context'
                      ? 'bg-green-100 text-green-700'
                      : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  {`{{${v}}}`}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 ml-4 flex-shrink-0">
          <button
            onClick={onEdit}
            className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
            title={isSystem ? '查看系统模板' : '编辑'}
          >
            {isSystem ? '查看' : '编辑'}
          </button>
          {!isSystem && !template.is_default && (
            <button
              onClick={onSetDefault}
              className="px-3 py-1.5 text-sm text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
              title="设为默认"
            >
              设为默认
            </button>
          )}
          {!isSystem && (
            <button
              onClick={onDelete}
              className="px-3 py-1.5 text-sm text-red-500 hover:bg-red-50 rounded-lg transition-colors"
              title="删除"
            >
              删除
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
