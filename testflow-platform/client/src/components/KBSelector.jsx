import React, { useState, useEffect } from 'react'
import { kbAPI } from '../api'

export default function KBSelector({ projectId, value = [], onChange }) {
  const [kbConfigs, setKbConfigs] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAssociate, setShowAssociate] = useState(false)

  useEffect(() => {
    if (!projectId) return
    loadConfigs()
  }, [projectId])

  const loadConfigs = async () => {
    setLoading(true)
    try {
      const res = await kbAPI.list(projectId)
      setKbConfigs(res.data.data || [])
    } catch {
      setKbConfigs([])
    }
    setLoading(false)
  }

  const selectedIds = value || []

  const handleToggle = (kbId) => {
    if (selectedIds.includes(kbId)) {
      onChange(selectedIds.filter(id => id !== kbId))
    } else {
      onChange([...selectedIds, kbId])
    }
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
      {kbConfigs.length === 0 ? (
        <div className="text-center py-3">
          <p className="text-xs text-gray-400 mb-2">暂无关联的知识库</p>
          <button
            onClick={() => setShowAssociate(true)}
            className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
          >
            + 关联知识库
          </button>
        </div>
      ) : (
        kbConfigs.map(kb => {
          const isSelected = selectedIds.includes(kb.kb_id)
          const isEnabled = kb.enabled === 1
          return (
            <label
              key={kb.id}
              className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-all ${
                isSelected && isEnabled ? 'bg-indigo-50 border border-indigo-200' : 'hover:bg-gray-50'
              } ${!isEnabled ? 'opacity-50' : ''}`}
            >
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => handleToggle(kb.kb_id)}
                disabled={!isEnabled}
                className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-sm text-gray-700 flex-1 truncate">
                📚 {kb.kb_name}
              </span>
              {!isEnabled && (
                <span className="text-xs text-gray-400">未启用</span>
              )}
            </label>
          )
        })
      )}

      {kbConfigs.length > 0 && (
        <div className="flex items-center justify-end pt-1 border-t border-gray-100">
          <button
            onClick={() => setShowAssociate(true)}
            className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
          >
            + 关联新知识库
          </button>
        </div>
      )}

      {/* Associate KB Modal - Simplified */}
      {showAssociate && (
        <AssociateKBModal
          projectId={projectId}
          existing={kbConfigs.map(k => k.kb_id)}
          onClose={() => setShowAssociate(false)}
          onSaved={() => {
            setShowAssociate(false)
            loadConfigs()
          }}
        />
      )}
    </div>
  )
}

function AssociateKBModal({ projectId, existing, onClose, onSaved }) {
  const [available, setAvailable] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [manualMode, setManualMode] = useState(false)
  const [manualId, setManualId] = useState('')
  const [manualName, setManualName] = useState('')

  useEffect(() => {
    loadAvailable()
  }, [])

  const loadAvailable = async () => {
    try {
      const res = await kbAPI.getAvailable(projectId)
      const data = res.data.data || []
      if (data.length === 0) {
        setManualMode(true)
      }
      setAvailable(data)
    } catch {
      setManualMode(true)
    }
    setLoading(false)
  }

  const handleAssociate = async (item) => {
    if (existing.includes(item.id || item.kb_id)) return
    setSaving(true)
    setError('')
    try {
      await kbAPI.associate(projectId, {
        kb_id: item.id || item.kb_id,
        kb_name: item.name || item.kb_name || '未命名知识库',
        kb_type: item.type || item.kb_type || 'shared',
      })
      onSaved()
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
    } catch (e) {
      setError(e.response?.data?.error || e.message)
    }
    setSaving(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="fixed inset-0 bg-black/30" onClick={onClose}></div>
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md max-h-[70vh] overflow-y-auto p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-gray-900">关联知识库</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">×</button>
        </div>

        {error && (
          <div className="p-2 mb-3 bg-red-50 border border-red-200 text-red-600 text-xs rounded-lg">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-500"></div>
          </div>
        ) : manualMode ? (
          /* Manual input mode */
          <div className="space-y-3">
            <p className="text-xs text-gray-500">
              ima 知识库暂不可用，请手动输入知识库信息关联：
            </p>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">知识库 ID</label>
              <input
                type="text"
                value={manualId}
                onChange={e => setManualId(e.target.value)}
                placeholder="例如：kb_abc123"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">知识库名称</label>
              <input
                type="text"
                value={manualName}
                onChange={e => setManualName(e.target.value)}
                placeholder="例如：电商支付系统需求文档"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={onClose}
                className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                取消
              </button>
              <button
                onClick={handleManualAssociate}
                disabled={saving}
                className="flex-1 px-3 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? '关联中...' : '确认关联'}
              </button>
            </div>
          </div>
        ) : (
          /* Available KBs list */
          <div className="space-y-1">
            {available.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-4">暂无可用知识库</p>
            ) : (
              available.map(kb => {
                const isAssociated = existing.includes(kb.id || kb.kb_id)
                return (
                  <div
                    key={kb.id || kb.kb_id}
                    className={`flex items-center justify-between p-3 rounded-lg ${
                      isAssociated ? 'bg-gray-50' : 'hover:bg-indigo-50 cursor-pointer'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">
                        📚 {kb.name || kb.kb_name}
                      </p>
                      <p className="text-xs text-gray-400">
                        {(kb.type || kb.kb_type || 'shared')} · {kb.doc_count || '?'} 篇文档
                      </p>
                    </div>
                    {isAssociated ? (
                      <span className="text-xs text-gray-400 px-2">已关联</span>
                    ) : (
                      <button
                        onClick={() => handleAssociate(kb)}
                        disabled={saving}
                        className="px-3 py-1 text-xs bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                      >
                        关联
                      </button>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}
      </div>
    </div>
  )
}
