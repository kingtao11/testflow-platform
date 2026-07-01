import React, { useState, useEffect, useCallback } from 'react'
import { kbAPI } from '../api'

export default function KBManager({ projectId }) {
  const [kbConfigs, setKbConfigs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showAssociate, setShowAssociate] = useState(false)

  const loadConfigs = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await kbAPI.list(projectId)
      setKbConfigs(res.data.data || [])
    } catch (e) {
      setError('加载知识库列表失败: ' + (e.response?.data?.error || e.message))
    }
    setLoading(false)
  }, [projectId])

  useEffect(() => { loadConfigs() }, [loadConfigs])

  const handleToggle = async (configId, currentEnabled) => {
    try {
      await kbAPI.update(projectId, configId, { enabled: currentEnabled === 1 ? 0 : 1 })
      loadConfigs()
    } catch (e) {
      alert('更新失败: ' + (e.response?.data?.error || e.message))
    }
  }

  const handleRemove = async (configId) => {
    if (!confirm('确定要取消关联这个知识库吗？AI 生成时将不再参考此知识库的内容。')) return
    try {
      await kbAPI.remove(projectId, configId)
      loadConfigs()
    } catch (e) {
      alert('取消关联失败: ' + (e.response?.data?.error || e.message))
    }
  }

  const handleMaxResults = async (configId, value) => {
    try {
      await kbAPI.update(projectId, configId, { max_results: value })
      loadConfigs()
    } catch (e) {
      alert('更新失败: ' + (e.response?.data?.error || e.message))
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">关联的知识库</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            AI 生成用例时将自动检索这些知识库中的相关内容
          </p>
        </div>
        <button
          onClick={() => setShowAssociate(true)}
          className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 transition-colors"
        >
          + 关联知识库
        </button>
      </div>

      {kbConfigs.length === 0 ? (
        <div className="text-center py-12 text-gray-400 bg-white rounded-xl border border-dashed border-gray-200">
          <div className="text-4xl mb-3">📚</div>
          <p className="text-sm">暂未关联知识库</p>
          <p className="text-xs mt-1">关联 ima 知识库后，AI 将基于项目文档生成更精准的用例</p>
        </div>
      ) : (
        <div className="space-y-3">
          {kbConfigs.map(kb => (
            <div key={kb.id} className="bg-white rounded-xl border border-gray-200 p-4 transition-all hover:shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xl">📚</span>
                    <h4 className="font-semibold text-gray-900 truncate">{kb.kb_name}</h4>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-gray-500 mt-1">
                    <span>类型: {kb.kb_type === 'mine' ? '我的知识库' : kb.kb_type === 'shared' ? '共享知识库' : '订阅知识库'}</span>
                    <span>ID: {kb.kb_id}</span>
                  </div>
                  <div className="flex items-center gap-4 mt-3">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={kb.enabled === 1}
                        onChange={() => handleToggle(kb.id, kb.enabled)}
                        className="w-4 h-4 rounded border-gray-300 text-indigo-600"
                      />
                      <span className="text-xs text-gray-600">
                        {kb.enabled === 1 ? '已启用' : '已停用'}
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-500">检索片段数:</span>
                      <select
                        value={kb.max_results || 3}
                        onChange={(e) => handleMaxResults(kb.id, parseInt(e.target.value))}
                        className="text-xs border border-gray-300 rounded px-2 py-0.5"
                      >
                        <option value={1}>1</option>
                        <option value={2}>2</option>
                        <option value={3}>3</option>
                        <option value={5}>5</option>
                        <option value={10}>10</option>
                      </select>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => handleRemove(kb.id)}
                  className="px-3 py-1.5 text-xs text-red-500 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0"
                >
                  取消关联
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Associate KB Modal — simplified inline version */}
      {showAssociate && (
        <AssociateKBModalSimple
          projectId={projectId}
          existing={kbConfigs.map(k => k.kb_id)}
          onClose={() => setShowAssociate(false)}
          onSaved={loadConfigs}
        />
      )}
    </div>
  )
}

function AssociateKBModalSimple({ projectId, existing, onClose, onSaved }) {
  const [available, setAvailable] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [selected, setSelected] = useState([])
  const [saving, setSaving] = useState(false)
  const [manualMode, setManualMode] = useState(false)
  const [manualId, setManualId] = useState('')
  const [manualName, setManualName] = useState('')

  useEffect(() => {
    kbAPI.getAvailable(projectId)
      .then(res => {
        const data = res.data.data || []
        if (data.length === 0) setManualMode(true)
        setAvailable(data)
      })
      .catch(() => setManualMode(true))
      .finally(() => setLoading(false))
  }, [projectId])

  const filtered = available.filter(kb => {
    const name = (kb.name || kb.kb_name || '').toLowerCase()
    const id = (kb.id || kb.kb_id || '').toLowerCase()
    const term = searchTerm.toLowerCase()
    return name.includes(term) || id.includes(term)
  })

  const toggleSelect = (item) => {
    const id = item.id || item.kb_id
    if (existing.includes(id)) return
    setSelected(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    )
  }

  const handleAssociate = async () => {
    setSaving(true)
    setError('')
    try {
      for (const selId of selected) {
        const item = available.find(kb => (kb.id || kb.kb_id) === selId)
        if (!item) continue
        await kbAPI.associate(projectId, {
          kb_id: item.id || item.kb_id,
          kb_name: item.name || item.kb_name || '未命名',
          kb_type: item.type || item.kb_type || 'shared',
        })
      }
      onSaved()
      onClose()
    } catch (e) {
      setError(e.response?.data?.error || e.message)
    }
    setSaving(false)
  }

  const handleManualAssociate = async () => {
    if (!manualId.trim() || !manualName.trim()) {
      setError('请填写知识库 ID 和名称')
      return
    }
    setSaving(true)
    setError('')
    try {
      await kbAPI.associate(projectId, {
        kb_id: manualId.trim(),
        kb_name: manualName.trim(),
        kb_type: 'shared',
      })
      onSaved()
      onClose()
    } catch (e) {
      setError(e.response?.data?.error || e.message)
    }
    setSaving(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="fixed inset-0 bg-black/30" onClick={onClose}></div>
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[80vh] overflow-y-auto p-6">
        <h3 className="font-semibold text-gray-900 mb-4">选择要关联的知识库</h3>

        {error && (
          <div className="p-2 mb-3 bg-red-50 border border-red-200 text-red-600 text-xs rounded-lg">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-500"></div>
          </div>
        ) : manualMode ? (
          <div className="space-y-3">
            <p className="text-xs text-gray-500">请输入 ima 知识库信息进行关联：</p>
            <input
              type="text" placeholder="知识库 ID（例如 kb_abc123）" value={manualId}
              onChange={e => setManualId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            />
            <input
              type="text" placeholder="知识库名称" value={manualName}
              onChange={e => setManualName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex gap-2 pt-2">
              <button onClick={onClose} className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">取消</button>
              <button onClick={handleManualAssociate} disabled={saving}
                className="flex-1 px-3 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50">
                {saving ? '关联中...' : '确认关联'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="relative mb-3">
              <input
                type="text"
                placeholder="搜索知识库..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
              />
              <span className="absolute left-3 top-2 text-gray-400 text-sm">🔍</span>
            </div>

            <div className="space-y-1 max-h-64 overflow-y-auto">
              {filtered.map(kb => {
                const id = kb.id || kb.kb_id
                const isExisting = existing.includes(id)
                const isSel = selected.includes(id)
                return (
                  <label
                    key={id}
                    className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-all ${
                      isExisting ? 'bg-gray-50 opacity-60' : isSel ? 'bg-indigo-50 border border-indigo-200' : 'hover:bg-gray-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSel}
                      onChange={() => toggleSelect(kb)}
                      disabled={isExisting}
                      className="w-4 h-4 rounded border-gray-300 text-indigo-600"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">
                        {kb.name || kb.kb_name}
                      </p>
                      <p className="text-xs text-gray-400">
                        {(kb.type || kb.kb_type || 'shared')} · {kb.doc_count || '?'} 篇
                      </p>
                    </div>
                    {isExisting && <span className="text-xs text-gray-400">已关联</span>}
                  </label>
                )
              })}
              {filtered.length === 0 && (
                <p className="text-sm text-gray-400 text-center py-4">无匹配结果</p>
              )}
            </div>

            <div className="flex gap-2 pt-4 border-t border-gray-100 mt-3">
              <button onClick={onClose} className="flex-1 px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">
                取消
              </button>
              <button
                onClick={handleAssociate}
                disabled={saving || selected.length === 0}
                className="flex-1 px-4 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
              >
                {selected.length > 0 ? `确认关联 (已选 ${selected.length} 个)` : '请先选择知识库'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
