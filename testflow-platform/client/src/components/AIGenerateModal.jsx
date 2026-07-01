import { useState, useCallback, useRef, useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { aiAPI, suiteAPI } from '../api'
import { useToast } from '../context/ToastContext'
import { useParams } from 'react-router-dom'
import TemplateSelector from './TemplateSelector'
import KBSelector from './KBSelector'

const DIMENSIONS = [
  { key: 'functional', label: '功能验证', color: 'bg-green-100 text-green-700 border-green-300', icon: '✅' },
  { key: 'boundary', label: '边界值', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: '📐' },
  { key: 'exception', label: '异常场景', color: 'bg-red-100 text-red-700 border-red-300', icon: '⚠️' },
  { key: 'compatibility', label: '兼容性', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: '🌐' },
  { key: 'security', label: '安全性', color: 'bg-purple-100 text-purple-700 border-purple-300', icon: '🔒' },
]

const DIMENSION_MAP = Object.fromEntries(DIMENSIONS.map(d => [d.key, d]))

export default function AIGenerateModal({ isOpen, onClose, suites = [], supplementMode = false, suiteId = null }) {
  const { projectId = '1' } = useParams()
  const queryClient = useQueryClient()
  const toast = useToast()

  // Form state
  const [description, setDescription] = useState('')
  const [selectedDimensions, setSelectedDimensions] = useState(['functional', 'boundary', 'exception'])
  const [targetSuiteId, setTargetSuiteId] = useState(suiteId || '')
  const [priorityHint, setPriorityHint] = useState('mixed')
  const [docFile, setDocFile] = useState(null)

  // Generation state
  const [phase, setPhase] = useState('input') // input | generating | preview
  const [currentSubPhase, setCurrentSubPhase] = useState('') // analysis | generating | filtering | self_review
  const [currentRound, setCurrentRound] = useState(0)
  const [generatedCases, setGeneratedCases] = useState([])
  const [selectedCases, setSelectedCases] = useState(new Set())
  const [editingIndex, setEditingIndex] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [generationId, setGenerationId] = useState(null)
  const [generating, setGenerating] = useState(false)
  const [elapsedTime, setElapsedTime] = useState(0)
  const [progressCount, setProgressCount] = useState(0)

  // Coverage tracking state
  const [dimensionInfo, setDimensionInfo] = useState(null) // { dimensions: {dim: {total, label}}, estimate }
  const [coverageStatus, setCoverageStatus] = useState(null) // { dim: {label, total, covered, percentage} }
  const [reviewMessages, setReviewMessages] = useState([]) // [{round, message, type}]
  const [roundMessages, setRoundMessages] = useState([]) // [{round, message}]
  const [phaseMessage, setPhaseMessage] = useState('')
  const [templateIds, setTemplateIds] = useState({})
  const [kbIds, setKbIds] = useState([])
  const [showAdvanced, setShowAdvanced] = useState(false)

  const timerRef = useRef(null)
  const caseCountRef = useRef(0)

  // Reset form when modal opens
  useEffect(() => {
    if (isOpen) {
      if (supplementMode) {
        setPhase('input')
        setDescription('')
        setSelectedDimensions(['boundary', 'exception'])
        setTargetSuiteId(suiteId || '')
      } else {
        setPhase('input')
        setDescription('')
        setSelectedDimensions(['functional', 'boundary', 'exception'])
        setTargetSuiteId(suiteId || '')
      }
      setGeneratedCases([])
      setSelectedCases(new Set())
      setEditingIndex(null)
      setGenerationId(null)
      setGenerating(false)
      setElapsedTime(0)
      setProgressCount(0)
      setDocFile(null)
      setCurrentSubPhase('')
      setCurrentRound(0)
      setDimensionInfo(null)
      setCoverageStatus(null)
      setReviewMessages([])
      setRoundMessages([])
      setPhaseMessage('')
    }
  }, [isOpen, supplementMode, suiteId])

  const toggleDimension = (key) => {
    setSelectedDimensions(prev =>
      prev.includes(key) ? prev.filter(d => d !== key) : [...prev, key]
    )
  }

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.name.endsWith('.md') && !file.name.endsWith('.txt')) {
      toast.error('仅支持 .md 和 .txt 格式')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('文件大小不能超过 2MB')
      return
    }
    setDocFile(file)
    const text = await file.text()
    setDescription(text)
  }

  const handleGenerate = useCallback(async () => {
    if (!description.trim() || description.trim().length < 10) {
      toast.error('功能描述至少需要 10 个字符')
      return
    }
    if (selectedDimensions.length === 0) {
      toast.error('请至少选择一个测试维度')
      return
    }

    // Reset auto-select index when generation starts
    caseCountRef.current = 0
    setPhase('generating')
    setGenerating(true)
    setGeneratedCases([])
    setSelectedCases(new Set())
    setElapsedTime(0)
    setProgressCount(0)
    setDimensionInfo(null)
    setCoverageStatus(null)
    setReviewMessages([])
    setRoundMessages([])
    setPhaseMessage('开始生成...')

    // Start timer
    timerRef.current = setInterval(() => {
      setElapsedTime(prev => prev + 1)
    }, 1000)

    try {
      const requestData = supplementMode
        ? { suite_id: targetSuiteId || undefined, dimensions: selectedDimensions, max_count: 15 }
        : {
            description,
            dimensions: selectedDimensions,
            suite_id: targetSuiteId || undefined,
            priority_hint: priorityHint,
            template_ids: Object.keys(templateIds).length > 0 ? templateIds : undefined,
            kb_ids: kbIds.length > 0 ? kbIds : undefined,
          }

      const response = supplementMode
        ? await aiAPI.supplement(projectId, requestData)
        : await aiAPI.generate(projectId, requestData)

      if (!response.ok) {
        const errData = await response.json()
        throw new Error(errData.error || '生成失败')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let currentEvent = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          const trimmed = line.trim()

          // Parse SSE event type
          if (trimmed.startsWith('event: ')) {
            currentEvent = trimmed.slice(7).trim()
            continue
          }

          if (!trimmed || !trimmed.startsWith('data: ')) continue

          try {
            const data = JSON.parse(trimmed.slice(6))

            switch (currentEvent) {
              case 'start':
                if (data.generation_id) setGenerationId(data.generation_id)
                setPhaseMessage(data.message || '开始生成...')
                break

              case 'phase':
                setCurrentSubPhase(data.phase || '')
                setCurrentRound(data.round || currentRound)
                setPhaseMessage(data.message || '')
                break

              case 'dimension':
                setDimensionInfo(data)
                break

              case 'round_start':
                setCurrentRound(data.round)
                setRoundMessages(prev => [...prev, { round: data.round, message: data.message }])
                setPhaseMessage(data.message)
                break

              case 'progress':
                // total_count = total cases so far (accurate), partial_count = cases in current streaming batch
                if (data.total_count !== undefined) setProgressCount(data.total_count)
                break

              case 'review':
                setReviewMessages(prev => [...prev, {
                  round: data.round || currentRound,
                  message: data.message,
                  accepted: data.accepted,
                  rejected: data.rejected,
                  type: data.rejected > 0 ? 'warning' : 'success',
                }])
                break

              case 'case':
                if (data.case) {
                  const idx = caseCountRef.current
                  caseCountRef.current += 1
                  setGeneratedCases(prev => [...prev, data.case])
                  setSelectedCases(prev => new Set([...prev, idx]))
                  setProgressCount(prev => prev + 1)
                }
                break

              case 'round_complete':
                if (data.coverage) setCoverageStatus(data.coverage)
                setRoundMessages(prev => [...prev, { round: data.round, message: data.message }])
                setPhaseMessage(data.message)
                break

              case 'coverage_complete':
                if (data.coverage) setCoverageStatus(data.coverage)
                setPhaseMessage(data.message || '覆盖完整')
                break

              case 'complete':
                setPhase('preview')
                if (data.coverage) setCoverageStatus(data.coverage)
                setPhaseMessage('')
                break

              case 'error':
                throw new Error(data.message || 'AI 生成出错')

              default:
                // Legacy event handling for supplement mode
                if (data.generation_id) setGenerationId(data.generation_id)
                if (data.case) {
                  setGeneratedCases(prev => [...prev, data.case])
                  setSelectedCases(prev => new Set([...prev, prev.size]))
                  setProgressCount(prev => prev + 1)
                }
                if (data.partial_count !== undefined) setProgressCount(data.partial_count)
                break
            }

            // Reset event for next message
            currentEvent = ''
          } catch (e) {
            if (e.message && !e.message.includes('JSON')) throw e
          }
        }
      }

      setPhase('preview')
    } catch (err) {
      toast.error(err.message || 'AI 生成失败')
      setPhase('input')
    } finally {
      setGenerating(false)
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [description, selectedDimensions, targetSuiteId, priorityHint, projectId, supplementMode, toast, currentRound])

  const handleConfirm = async () => {
    if (selectedCases.size === 0) {
      toast.error('请至少选择一条用例')
      return
    }

    const casesToCreate = [...selectedCases].map(idx => generatedCases[idx]).filter(Boolean)

    try {
      const result = await aiAPI.confirm(projectId, generationId, {
        cases: casesToCreate,
        suite_id: targetSuiteId || undefined,
      })

      if (result.data?.success) {
        toast.success(`成功创建 ${casesToCreate.length} 条 AI 用例`)
        queryClient.invalidateQueries(['cases'])
        queryClient.invalidateQueries(['suites'])
        onClose()
      } else {
        toast.error(result.data?.error || '创建失败')
      }
    } catch (err) {
      toast.error(err.response?.data?.error || '创建失败')
    }
  }

  const toggleCaseSelection = (idx) => {
    setSelectedCases(prev => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  const selectAll = () => setSelectedCases(new Set(generatedCases.map((_, i) => i)))
  const deselectAll = () => setSelectedCases(new Set())
  const invertSelection = () => {
    const all = new Set(generatedCases.map((_, i) => i))
    const selected = new Set(selectedCases)
    const inverted = new Set()
    all.forEach(i => { if (!selected.has(i)) inverted.add(i) })
    setSelectedCases(inverted)
  }

  const removeCase = (idx) => {
    setGeneratedCases(prev => prev.filter((_, i) => i !== idx))
    setSelectedCases(prev => {
      const next = new Set()
      prev.forEach(i => {
        if (i < idx) next.add(i)
        else if (i > idx) next.add(i - 1)
      })
      return next
    })
    if (editingIndex === idx) setEditingIndex(null)
  }

  const startEdit = (idx) => {
    setEditingIndex(idx)
    const c = generatedCases[idx]
    setEditForm({
      title: c.title || '',
      precondition: c.precondition || '',
      steps: Array.isArray(c.steps) ? [...c.steps] : [c.steps || ''],
      expected_result: c.expected_result || '',
      priority: c.priority || 'P2',
      ai_dimension: c.ai_dimension || 'functional',
    })
  }

  const saveEdit = (idx) => {
    setGeneratedCases(prev => {
      const next = [...prev]
      next[idx] = { ...next[idx], ...editForm }
      return next
    })
    setEditingIndex(null)
  }

  const addStep = () => {
    setEditForm(prev => ({ ...prev, steps: [...prev.steps, ''] }))
  }

  const removeStep = (stepIdx) => {
    setEditForm(prev => ({ ...prev, steps: prev.steps.filter((_, i) => i !== stepIdx) }))
  }

  const updateStep = (stepIdx, value) => {
    setEditForm(prev => ({
      ...prev,
      steps: prev.steps.map((s, i) => i === stepIdx ? value : s),
    }))
  }

  const handleRegenerate = () => {
    if (window.confirm('重新生成将覆盖当前结果，确定继续？')) {
      handleGenerate()
    }
  }

  // Sub-phase display helper
  const getSubPhaseDisplay = () => {
    const icons = {
      analysis: '🔍',
      generating: '✨',
      filtering: '🧹',
      self_review: '🔎',
    }
    const labels = {
      analysis: '维度分析',
      generating: `第 ${currentRound} 轮生成`,
      filtering: `第 ${currentRound} 轮过滤`,
      self_review: `第 ${currentRound} 轮自审`,
    }
    return {
      icon: icons[currentSubPhase] || '✨',
      label: labels[currentSubPhase] || '处理中',
    }
  }

  if (!isOpen) return null

  // Flatten suites for dropdown (recursive)
  const flattenSuites = (suites, level = 0) => {
    const result = []
    suites.forEach(s => {
      result.push({ id: s.id, name: `${'—'.repeat(level)} ${s.name}` })
      if (s.children?.length) {
        result.push(...flattenSuites(s.children, level + 1))
      }
    })
    return result
  }
  const flatSuites = flattenSuites(suites)

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-8 px-4 bg-black/50" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-indigo-600 to-purple-600 text-white">
          <div className="flex items-center gap-3">
            <span className="text-xl">✨</span>
            <h2 className="text-lg font-semibold">
              {supplementMode ? 'AI 补充测试场景' : 'AI 覆盖率驱动生成'}
            </h2>
            {generating && currentRound > 0 && (
              <span className="text-xs bg-white/20 rounded-full px-2 py-0.5">第 {currentRound} 轮</span>
            )}
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white text-xl">&times;</button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Phase: Input */}
          {phase === 'input' && (
            <div className="space-y-5">
              {/* Privacy warning */}
              <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
                <span>⚠️</span>
                <span>您的功能描述将发送至 AI 模型进行用例生成，请确保不包含真实密码、内部 IP 等敏感信息</span>
              </div>

              {/* Mode explanation */}
              {!supplementMode && (
                <div className="flex items-start gap-2 p-3 bg-indigo-50 border border-indigo-200 rounded-lg text-sm text-indigo-800">
                  <span>💡</span>
                  <span>覆盖率驱动模式：AI 会先分析功能覆盖维度，然后分轮次生成用例，每轮自动去重和质量过滤，直到所有维度场景覆盖完整为止。无需手动设置数量上限。</span>
                </div>
              )}

              {/* Prompt Template Selector */}
              {!supplementMode && (
                <details className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                  <summary className="px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-700">🤖 Prompt 模板</span>
                      <span className="text-xs text-gray-400">
                        {Object.keys(templateIds).length > 0
                          ? `已选择 ${Object.keys(templateIds).length} 个模板`
                          : '使用系统默认'}
                      </span>
                    </div>
                  </summary>
                  <div className="px-4 pb-4 border-t border-gray-100 pt-3">
                    <TemplateSelector
                      projectId={projectId}
                      value={templateIds}
                      onChange={setTemplateIds}
                    />
                  </div>
                </details>
              )}

              {/* Knowledge Base Selector */}
              {!supplementMode && (
                <details className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                  <summary className="px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-700">📚 知识库</span>
                      <span className="text-xs text-gray-400">
                        {kbIds.length > 0
                          ? `已选择 ${kbIds.length} 个知识库`
                          : '未选择'}
                      </span>
                    </div>
                  </summary>
                  <div className="px-4 pb-4 border-t border-gray-100 pt-3">
                    <KBSelector
                      projectId={projectId}
                      value={kbIds}
                      onChange={setKbIds}
                    />
                  </div>
                </details>
              )}

              {/* Description */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">功能描述 <span className="text-red-500">*</span></label>
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="input-field min-h-[120px]"
                  placeholder='请描述要测试的功能，如"用户注册功能，支持手机号和邮箱两种注册方式"'
                />
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-gray-400">{description.length} / 5000 字符</span>
                  {!supplementMode && (
                    <label className="text-xs text-indigo-600 cursor-pointer hover:text-indigo-800">
                      📎 上传需求文档(.md/.txt)
                      <input type="file" accept=".md,.txt" onChange={handleFileUpload} className="hidden" />
                    </label>
                  )}
                </div>
                {docFile && <p className="text-xs text-gray-500 mt-1">已上传: {docFile.name}</p>}
              </div>

              {/* Dimensions */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">测试维度 <span className="text-red-500">*</span></label>
                <div className="flex flex-wrap gap-2">
                  {DIMENSIONS.map(dim => (
                    <button
                      key={dim.key}
                      onClick={() => toggleDimension(dim.key)}
                      className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-all ${
                        selectedDimensions.includes(dim.key)
                          ? `${dim.color} ring-2 ring-offset-1 ring-indigo-400`
                          : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {selectedDimensions.includes(dim.key) && '✓ '}
                      {dim.icon} {dim.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-400 mt-2">
                  AI 将确保选定的每个维度都有充分的测试覆盖
                </p>
              </div>

              {/* Config row - simplified (no max_count) */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">目标目录</label>
                  <select
                    value={targetSuiteId}
                    onChange={e => setTargetSuiteId(e.target.value)}
                    className="select-field"
                  >
                    <option value="">根目录</option>
                    {flatSuites.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                {!supplementMode && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">优先级偏向</label>
                    <select
                      value={priorityHint}
                      onChange={e => setPriorityHint(e.target.value)}
                      className="select-field"
                    >
                      <option value="mixed">混合</option>
                      <option value="high">偏高</option>
                      <option value="medium">中等</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Phase: Generating - Coverage-driven display */}
          {phase === 'generating' && (
            <div className="space-y-4">
              {/* Status indicator */}
              <div className="flex flex-col items-center py-4 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="flex gap-1">
                    <span className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                    <span className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                    <span className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                  </div>
                  <span className="text-gray-700 font-medium">
                    {getSubPhaseDisplay().icon} {getSubPhaseDisplay().label}
                  </span>
                </div>
                <p className="text-sm text-gray-500">{phaseMessage}</p>
                <p className="text-xs text-gray-400">
                  已生成 {progressCount} 条 · 已用时 {elapsedTime} 秒 · 第 {currentRound} 轮
                </p>
              </div>

              {/* Dimension Coverage Progress */}
              {dimensionInfo && (
                <div className="bg-gray-50 rounded-lg p-4 space-y-3">
                  <h3 className="text-sm font-medium text-gray-700 mb-2">📊 覆盖维度进度</h3>
                  {Object.entries(dimensionInfo.dimensions || {}).map(([dim, info]) => {
                    const coverage = coverageStatus?.[dim]
                    const percentage = coverage?.percentage || 0
                    const isSelected = selectedDimensions.includes(dim)
                    if (!isSelected) return null

                    return (
                      <div key={dim} className="flex items-center gap-3">
                        <span className="text-sm w-16 text-gray-600">{info.label || DIMENSION_MAP[dim]?.label}</span>
                        <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              percentage >= 100 ? 'bg-green-500' :
                              percentage >= 50 ? 'bg-indigo-500' :
                              'bg-amber-500'
                            }`}
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                        <span className="text-xs text-gray-500 w-20 text-right">
                          {coverage ? `${coverage.covered}/${coverage.total}` : `${info.total} 场景`}
                        </span>
                        {percentage >= 100 && <span className="text-green-500">✓</span>}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Round/Review Messages */}
              {(roundMessages.length > 0 || reviewMessages.length > 0) && (
                <div className="space-y-2">
                  {roundMessages.slice(-3).map((msg, idx) => (
                    <div key={idx} className="flex items-center gap-2 p-2 bg-indigo-50 rounded-lg text-sm">
                      <span className="text-indigo-600 font-medium">第 {msg.round} 轮</span>
                      <span className="text-gray-600">{msg.message}</span>
                    </div>
                  ))}
                  {reviewMessages.slice(-2).map((msg, idx) => (
                    <div key={idx} className={`flex items-center gap-2 p-2 rounded-lg text-sm ${
                      msg.type === 'warning' ? 'bg-amber-50 text-amber-700' : 'bg-green-50 text-green-700'
                    }`}>
                      <span>{msg.type === 'warning' ? '🧹' : '✅'}</span>
                      <span>{msg.message}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Latest generated cases preview */}
              {generatedCases.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs text-gray-400 mb-1">最新生成：</p>
                  {generatedCases.slice(-3).map((c, idx) => (
                    <div key={idx} className="p-2 bg-indigo-50 rounded-lg text-sm animate-fade-in flex items-center gap-2">
                      <span className={`px-1.5 py-0.5 rounded text-xs ${
                        DIMENSION_MAP[c.ai_dimension]?.color || 'bg-gray-100 text-gray-600'
                      }`}>
                        {DIMENSION_MAP[c.ai_dimension]?.label || c.ai_dimension}
                      </span>
                      <span className="text-indigo-700 font-medium">{c.title}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Phase: Preview */}
          {phase === 'preview' && (
            <div className="space-y-3">
              {/* Coverage summary */}
              {coverageStatus && (
                <div className="bg-gradient-to-r from-green-50 to-indigo-50 rounded-lg p-4 border border-green-200">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-lg">🎉</span>
                    <span className="font-medium text-gray-800">覆盖率驱动生成完成</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-2">
                    {Object.entries(coverageStatus).map(([dim, info]) => {
                      const isSelected = selectedDimensions.includes(dim)
                      if (!isSelected) return null
                      return (
                        <div key={dim} className="flex items-center gap-2">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm ${
                            info.percentage >= 100 ? 'bg-green-200 text-green-700' :
                            info.percentage >= 50 ? 'bg-indigo-200 text-indigo-700' :
                            'bg-amber-200 text-amber-700'
                          }`}>
                            {info.percentage >= 100 ? '✓' : `${info.percentage}%`}
                          </div>
                          <div>
                            <span className="text-sm font-medium text-gray-700">{info.label}</span>
                            <span className="text-xs text-gray-400 ml-1">{info.covered}/{info.total}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Review history */}
              {reviewMessages.length > 0 && (
                <div className="bg-gray-50 rounded-lg p-3 text-xs space-y-1">
                  <span className="font-medium text-gray-600">🧹 质量过滤记录：</span>
                  {reviewMessages.map((msg, idx) => (
                    <div key={idx} className="text-gray-500">
                      第 {msg.round} 轮：{msg.message}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between text-sm text-gray-500 mb-2">
                <span>生成完成，共 {generatedCases.length} 条高质量用例</span>
                <span>已选 {selectedCases.size}/{generatedCases.length} 条</span>
              </div>

              {generatedCases.map((c, idx) => (
                <div
                  key={idx}
                  className={`border rounded-lg p-3 transition-all ${
                    selectedCases.has(idx) ? 'border-indigo-300 bg-indigo-50/30' : 'border-gray-200 bg-gray-50/50'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedCases.has(idx)}
                      onChange={() => toggleCaseSelection(idx)}
                      className="mt-1 h-4 w-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
                    />
                    <div className="flex-1 min-w-0">
                      {editingIndex === idx ? (
                        /* Edit mode */
                        <div className="space-y-3 bg-white p-3 rounded-lg border border-gray-200">
                          <div>
                            <label className="text-xs text-gray-500">标题</label>
                            <input
                              value={editForm.title}
                              onChange={e => setEditForm(prev => ({ ...prev, title: e.target.value }))}
                              className="input-field text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500">前置条件</label>
                            <input
                              value={editForm.precondition}
                              onChange={e => setEditForm(prev => ({ ...prev, precondition: e.target.value }))}
                              className="input-field text-sm"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500">步骤</label>
                            {editForm.steps.map((step, sIdx) => (
                              <div key={sIdx} className="flex gap-1 mb-1">
                                <span className="text-xs text-gray-400 mt-1.5 w-5">{sIdx + 1}.</span>
                                <input
                                  value={step}
                                  onChange={e => updateStep(sIdx, e.target.value)}
                                  className="input-field text-sm flex-1"
                                />
                                <button onClick={() => removeStep(sIdx)} className="text-red-400 hover:text-red-600 text-xs px-1">✕</button>
                              </div>
                            ))}
                            <button onClick={addStep} className="text-xs text-indigo-600 hover:text-indigo-800 mt-1">+ 添加步骤</button>
                          </div>
                          <div>
                            <label className="text-xs text-gray-500">预期结果</label>
                            <textarea
                              value={editForm.expected_result}
                              onChange={e => setEditForm(prev => ({ ...prev, expected_result: e.target.value }))}
                              className="input-field text-sm" rows={2}
                            />
                          </div>
                          <div className="flex gap-3">
                            <div>
                              <label className="text-xs text-gray-500">优先级</label>
                              <select
                                value={editForm.priority}
                                onChange={e => setEditForm(prev => ({ ...prev, priority: e.target.value }))}
                                className="select-field text-sm"
                              >
                                <option value="P0">P0</option>
                                <option value="P1">P1</option>
                                <option value="P2">P2</option>
                                <option value="P3">P3</option>
                              </select>
                            </div>
                            <div>
                              <label className="text-xs text-gray-500">维度</label>
                              <select
                                value={editForm.ai_dimension}
                                onChange={e => setEditForm(prev => ({ ...prev, ai_dimension: e.target.value }))}
                                className="select-field text-sm"
                              >
                                {DIMENSIONS.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}
                              </select>
                            </div>
                          </div>
                          <div className="flex justify-end gap-2 pt-2">
                            <button onClick={() => setEditingIndex(null)} className="btn-secondary text-xs">取消</button>
                            <button onClick={() => saveEdit(idx)} className="btn-primary text-xs">确认</button>
                          </div>
                        </div>
                      ) : (
                        /* View mode */
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-medium text-sm text-gray-900">{c.title}</span>
                            <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                              c.priority === 'P0' ? 'bg-red-100 text-red-700' :
                              c.priority === 'P1' ? 'bg-orange-100 text-orange-700' :
                              c.priority === 'P2' ? 'bg-blue-100 text-blue-700' :
                              'bg-gray-100 text-gray-700'
                            }`}>{c.priority}</span>
                            <span className={`px-1.5 py-0.5 rounded text-xs ${
                              DIMENSION_MAP[c.ai_dimension]?.color || 'bg-gray-100 text-gray-600'
                            }`}>
                              {DIMENSION_MAP[c.ai_dimension]?.icon} {DIMENSION_MAP[c.ai_dimension]?.label || c.ai_dimension}
                            </span>
                          </div>
                          {c.precondition && (
                            <p className="text-xs text-gray-500 mb-1">前置: {c.precondition}</p>
                          )}
                          <p className="text-xs text-gray-500">
                            步骤: {Array.isArray(c.steps) ? c.steps.join(' → ') : c.steps}
                          </p>
                          <p className="text-xs text-gray-500">预期: {c.expected_result}</p>
                        </div>
                      )}
                    </div>
                    {editingIndex !== idx && (
                      <div className="flex gap-1 flex-shrink-0">
                        <button onClick={() => startEdit(idx)} className="px-2 py-1 text-xs text-indigo-600 hover:bg-indigo-50 rounded">编辑</button>
                        <button onClick={() => removeCase(idx)} className="px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded">删除</button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
          <div className="flex gap-2">
            {phase === 'preview' && (
              <>
                <button onClick={selectAll} className="btn-secondary text-xs">全选</button>
                <button onClick={invertSelection} className="btn-secondary text-xs">反选</button>
                <button onClick={deselectAll} className="btn-secondary text-xs">取消全选</button>
                <button onClick={handleRegenerate} className="btn-secondary text-xs">重新生成</button>
              </>
            )}
          </div>
          <div className="flex gap-3">
            <button onClick={onClose} className="btn-secondary">取消</button>
            {phase === 'input' && (
              <button
                onClick={handleGenerate}
                disabled={!description.trim() || selectedDimensions.length === 0}
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-lg text-sm font-medium hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              >
                ✨ 覆盖率驱动生成
              </button>
            )}
            {phase === 'generating' && (
              <button disabled className="px-4 py-2 bg-gradient-to-r from-indigo-400 to-purple-400 text-white rounded-lg text-sm font-medium cursor-wait">
                ✨ 生成中...
              </button>
            )}
            {phase === 'preview' && (
              <button
                onClick={handleConfirm}
                disabled={selectedCases.size === 0}
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-lg text-sm font-medium hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              >
                ✨ 确认创建 {selectedCases.size} 条
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
