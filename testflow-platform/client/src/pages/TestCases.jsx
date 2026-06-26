import { useState, useCallback } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { caseAPI, suiteAPI } from '../api'
import { useToast } from '../context/ToastContext'
import Modal from '../components/Modal'
import Tag from '../components/Tag'
import Pagination from '../components/Pagination'
import SuiteTree from '../components/SuiteTree'
import CaseForm from '../components/CaseForm'
import AIGenerateModal from '../components/AIGenerateModal'
import AddToIterationModal from '../components/AddToIterationModal'

export default function TestCases() {
  const { projectId = '1' } = useParams()
  const queryClient = useQueryClient()
  const toast = useToast()

  const [filters, setFilters] = useState({ suite_id: '', priority: '', keyword: '', page: 1, limit: 20 })
  const [selectedSuite, setSelectedSuite] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [showSuiteModal, setShowSuiteModal] = useState(false)
  const [editCase, setEditCase] = useState(null)
  const [detailCase, setDetailCase] = useState(null)
  const [newSuiteParentId, setNewSuiteParentId] = useState(null)
  const [suiteForm, setSuiteForm] = useState({ name: '', parent_id: null })
  const [editSuite, setEditSuite] = useState(null)
  const [showEditSuiteModal, setShowEditSuiteModal] = useState(false)
  const [importFile, setImportFile] = useState(null)
  const [searchInput, setSearchInput] = useState('')
  const [showAIGenerate, setShowAIGenerate] = useState(false)
  const [showAISupplement, setShowAISupplement] = useState(false)

  // Checkbox selection for batch operations
  const [selectedCaseIds, setSelectedCaseIds] = useState([])
  const [showAddToIterationModal, setShowAddToIterationModal] = useState(false)

  const { data: casesData, isLoading: casesLoading } = useQuery({
    queryKey: ['cases', projectId, filters],
    queryFn: () => caseAPI.list(projectId, filters),
  })

  const { data: suitesData } = useQuery({
    queryKey: ['suites', projectId],
    queryFn: () => suiteAPI.list(projectId),
  })

  const cases = casesData?.data?.data?.list || []
  const total = casesData?.data?.data?.pagination?.total || 0
  const suites = suitesData?.data?.data || []

  // Flatten suite tree into id→name lookup map
  const suiteNameMap = {}
  const flattenSuites = (list) => {
    list.forEach(s => {
      suiteNameMap[s.id] = s.name
      if (s.children && s.children.length > 0) flattenSuites(s.children)
    })
  }
  flattenSuites(suites)

  const createCaseMutation = useMutation({
    mutationFn: (data) => caseAPI.create(projectId, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['cases'])
      queryClient.invalidateQueries(['suites'])
      setShowCreateModal(false)
      toast.success('用例创建成功')
    },
    onError: (err) => toast.error(err.response?.data?.message || '创建失败'),
  })

  const updateCaseMutation = useMutation({
    mutationFn: ({ id, data }) => caseAPI.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['cases'])
      setShowEditModal(false)
      setEditCase(null)
      toast.success('用例更新成功')
    },
    onError: (err) => toast.error(err.response?.data?.message || '更新失败'),
  })

  const deleteCaseMutation = useMutation({
    mutationFn: (id) => caseAPI.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries(['cases'])
      queryClient.invalidateQueries(['suites'])
      toast.success('用例已删除')
    },
    onError: (err) => toast.error(err.response?.data?.message || '删除失败'),
  })

  const createSuiteMutation = useMutation({
    mutationFn: (data) => suiteAPI.create(projectId, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['suites'])
      setShowSuiteModal(false)
      setSuiteForm({ name: '', parent_id: null })
      toast.success('套件创建成功')
    },
    onError: (err) => toast.error(err.response?.data?.message || '创建套件失败'),
  })

  const updateSuiteMutation = useMutation({
    mutationFn: (data) => suiteAPI.update(projectId, data.id, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['suites'])
      setShowEditSuiteModal(false)
      setEditSuite(null)
      toast.success('套件更新成功')
    },
    onError: (err) => toast.error(err.response?.data?.message || '更新套件失败'),
  })

  const deleteSuiteMutation = useMutation({
    mutationFn: (id) => suiteAPI.delete(projectId, id),
    onSuccess: () => {
      queryClient.invalidateQueries(['suites'])
      if (selectedSuite === editSuite?.id) {
        setSelectedSuite('')
        setFilters((prev) => ({ ...prev, suite_id: '', page: 1 }))
      }
      toast.success('套件已删除')
    },
    onError: (err) => toast.error(err.response?.data?.message || '删除套件失败'),
  })

  const importMutation = useMutation({
    mutationFn: (formData) => caseAPI.import(projectId, formData),
    onSuccess: () => {
      queryClient.invalidateQueries(['cases'])
      queryClient.invalidateQueries(['suites'])
      setShowImportModal(false)
      setImportFile(null)
      toast.success('导入成功')
    },
    onError: (err) => toast.error(err.response?.data?.message || '导入失败'),
  })

  const handleSuiteSelect = (suiteId) => {
    setSelectedSuite(suiteId)
    setFilters((prev) => ({ ...prev, suite_id: suiteId || '', page: 1 }))
  }

  const handleSuiteCreate = (parentId) => {
    setNewSuiteParentId(parentId)
    setSuiteForm({ name: '', parent_id: parentId })
    setShowSuiteModal(true)
  }

  const handleSuiteEdit = (suite) => {
    setEditSuite(suite)
    setShowEditSuiteModal(true)
  }

  const handleSuiteDelete = (suite) => {
    if (window.confirm(`确定删除套件「${suite.name}」吗？\n\n注意：只有空套件（无子套件、无用例）才能删除。`)) {
      deleteSuiteMutation.mutate(suite.id)
    }
  }

  const handleSearch = () => {
    setFilters((prev) => ({ ...prev, keyword: searchInput, page: 1 }))
  }

  const handleImport = () => {
    if (!importFile) return
    const fd = new FormData()
    fd.append('file', importFile)
    importMutation.mutate(fd)
  }

  // Checkbox operations
  const toggleCaseSelect = (caseId) => {
    setSelectedCaseIds(prev =>
      prev.includes(caseId) ? prev.filter(id => id !== caseId) : [...prev, caseId]
    )
  }

  const toggleAllCases = () => {
    const allIds = cases.map(c => c.id)
    if (selectedCaseIds.length === allIds.length && allIds.length > 0) {
      setSelectedCaseIds([])
    } else {
      setSelectedCaseIds(allIds)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-gray-900">测试用例</h1>
        <div className="flex gap-2">
          <button
            onClick={() => setShowAISupplement(true)}
            className="px-3 py-2 text-sm text-purple-600 bg-purple-50 hover:bg-purple-100 rounded-lg border border-purple-200 transition-colors"
          >
            🔍 AI 补充场景
          </button>
          <button
            onClick={() => setShowAIGenerate(true)}
            className="px-3 py-2 text-sm text-white bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 rounded-lg shadow-sm transition-all"
          >
            ✨ AI 生成用例
          </button>
          <button onClick={() => setShowImportModal(true)} className="btn-secondary">
            导入用例
          </button>
          <button onClick={() => setShowCreateModal(true)} className="btn-primary">
            + 新建用例
          </button>
        </div>
      </div>

      <div className="flex gap-6">
        {/* Suite Tree Panel */}
        <div className="w-56 flex-shrink-0">
          <div className="card p-4">
            <SuiteTree
              suites={suites}
              selectedId={selectedSuite}
              onSelect={handleSuiteSelect}
              onCreate={handleSuiteCreate}
              onEdit={handleSuiteEdit}
              onDelete={handleSuiteDelete}
              onRefresh={() => queryClient.invalidateQueries(['suites'])}
            />
          </div>
        </div>

        {/* Case List Panel */}
        <div className="flex-1 min-w-0">
          {/* Filters */}
          <div className="card p-4 mb-4">
            <div className="flex items-center gap-3 flex-wrap">
              <select
                value={filters.priority}
                onChange={(e) => setFilters((prev) => ({ ...prev, priority: e.target.value, page: 1 }))}
                className="select-field w-28"
              >
                <option value="">全部优先级</option>
                <option value="P0">P0</option>
                <option value="P1">P1</option>
                <option value="P2">P2</option>
                <option value="P3">P3</option>
                <option value="P4">P4</option>
              </select>

              <select
                value={filters.ai_generated || ''}
                onChange={(e) => setFilters((prev) => ({ ...prev, ai_generated: e.target.value, page: 1 }))}
                className="select-field w-28"
              >
                <option value="">全部来源</option>
                <option value="1">AI 生成</option>
                <option value="0">手动创建</option>
              </select>

              <div className="flex gap-2 flex-1 max-w-xs">
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleSearch() }}
                  placeholder="搜索标题或标签..."
                  className="input-field flex-1"
                />
                <button onClick={handleSearch} className="btn-secondary">搜索</button>
              </div>

              {filters.keyword && (
                <span className="text-sm text-gray-500">
                  关键词: "{filters.keyword}"
                  <button
                    onClick={() => { setSearchInput(''); setFilters((p) => ({ ...p, keyword: '', page: 1 })) }}
                    className="ml-1 text-red-500 hover:text-red-700"
                  >
                    ✕
                  </button>
                </span>
              )}
            </div>
          </div>

          {/* Batch Action Bar */}
          {selectedCaseIds.length > 0 && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-3 mb-4 flex items-center justify-between">
              <span className="text-sm font-medium text-indigo-700">已选 {selectedCaseIds.length} 条</span>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowAddToIterationModal(true)}
                  className="btn-secondary btn-sm inline-flex items-center gap-1.5"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                  </svg>
                  添加到迭代
                </button>
                <button
                  onClick={() => setSelectedCaseIds([])}
                  className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
                >
                  取消选择
                </button>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50">
                    <th className="w-12 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={selectedCaseIds.length === cases.length && cases.length > 0}
                        onChange={toggleAllCases}
                        className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-12">#</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3">标题</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-24">优先级</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-32">套件</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-4 py-3 w-40">标签</th>
                    <th className="text-right text-xs font-medium text-gray-500 uppercase px-4 py-3 w-28">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {casesLoading ? (
                    <tr>
                      <td colSpan={7} className="text-center py-12 text-gray-400">加载中...</td>
                    </tr>
                  ) : cases.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-12 text-gray-400">暂无用例</td>
                    </tr>
                  ) : (
                    cases.map((c) => (
                      <tr key={c.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedCaseIds.includes(c.id)}
                            onChange={() => toggleCaseSelect(c.id)}
                            className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                          />
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-400">{c.case_number || c.id}</td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => { setDetailCase(c); setShowDetailModal(true) }}
                            className="text-sm text-indigo-600 hover:text-indigo-800 hover:underline text-left"
                          >
                            {c.ai_generated === 1 && (
                              <span className="inline-flex items-center px-1 py-0.5 mr-1 text-[10px] font-medium bg-gradient-to-r from-indigo-100 to-purple-100 text-purple-700 rounded">✨ AI</span>
                            )}
                            {c.title}
                          </button>
                        </td>
                        <td className="px-4 py-3"><Tag>{c.priority}</Tag></td>
                        <td className="px-4 py-3 text-sm text-gray-600">{suiteNameMap[c.suite_id] || '-'}</td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1 flex-wrap">
                            {typeof c.tags === 'string' ? c.tags.split(',').filter(Boolean).slice(0, 3).map((t, i) => (
                              <span key={i} className="px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">{t.trim()}</span>
                            )) : (c.tags || []).slice(0, 3).map((t, i) => (
                              <span key={i} className="px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded text-xs">{t}</span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => { setEditCase(c); setShowEditModal(true) }}
                              className="px-2 py-1 text-xs text-indigo-600 hover:bg-indigo-50 rounded"
                            >
                              编辑
                            </button>
                            <button
                              onClick={() => {
                                if (window.confirm('确定删除此用例？')) deleteCaseMutation.mutate(c.id)
                              }}
                              className="px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded"
                            >
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-4 pb-4">
              <Pagination
                current={filters.page}
                total={Math.ceil(total / filters.limit) || 1}
                totalItems={total}
                onChange={(p) => setFilters((prev) => ({ ...prev, page: p }))}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Create Case Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="新建测试用例"
        size="lg"
      >
        <CaseForm
          initial={{ suite_id: selectedSuite }}
          suites={suites}
          onSubmit={(data) => createCaseMutation.mutate(data)}
          onCancel={() => setShowCreateModal(false)}
          loading={createCaseMutation.isPending}
        />
      </Modal>

      {/* Edit Case Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => { setShowEditModal(false); setEditCase(null) }}
        title="编辑测试用例"
        size="lg"
      >
        {editCase && (
          <CaseForm
            initial={editCase}
            suites={suites}
            onSubmit={(data) => updateCaseMutation.mutate({ id: editCase.id, data })}
            onCancel={() => { setShowEditModal(false); setEditCase(null) }}
            loading={updateCaseMutation.isPending}
          />
        )}
      </Modal>

      {/* Detail Modal */}
      <Modal
        isOpen={showDetailModal}
        onClose={() => { setShowDetailModal(false); setDetailCase(null) }}
        title="用例详情"
        size="lg"
      >
        {detailCase && (
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-semibold text-gray-900">{detailCase.title}</h3>
              <div className="flex gap-2 mt-2">
                <Tag>{detailCase.priority}</Tag>
                <span className="text-sm text-gray-400">#{detailCase.case_number}</span>
              </div>
            </div>

            {detailCase.precondition && (
              <div>
                <h4 className="text-sm font-medium text-gray-700 mb-1">前置条件</h4>
                <p className="text-sm text-gray-600 bg-gray-50 rounded-lg p-3">{detailCase.precondition}</p>
              </div>
            )}

            <div>
              <h4 className="text-sm font-medium text-gray-700 mb-1">测试步骤</h4>
              {(() => {
                const steps = typeof detailCase.steps === 'string' ? JSON.parse(detailCase.steps || '[]') : (detailCase.steps || []);
                return steps.length > 0 ? (
                  <div className="space-y-2">
                    {steps.map((step, idx) => (
                      <div key={idx} className="flex gap-2 p-2 bg-gray-50 rounded-lg">
                        <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
                          {idx + 1}
                        </span>
                        <div className="text-sm text-gray-600">
                          <p>{typeof step === 'string' ? step : step.action}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-400">无</p>
                );
              })()}
            </div>

            {detailCase.expected_result && (
              <div>
                <h4 className="text-sm font-medium text-gray-700 mb-1">预期结果</h4>
                <p className="text-sm text-gray-600 bg-gray-50 rounded-lg p-3">{detailCase.expected_result}</p>
              </div>
            )}

            {detailCase.tags && (
              <div>
                <h4 className="text-sm font-medium text-gray-700 mb-1">标签</h4>
                <div className="flex gap-1 flex-wrap">
                  {typeof detailCase.tags === 'string' ? detailCase.tags.split(',').filter(Boolean).map((t, i) => (
                    <span key={i} className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded text-xs">{t.trim()}</span>
                  )) : (detailCase.tags || []).map((t, i) => (
                    <span key={i} className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded text-xs">{t}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Suite Create Modal */}
      <Modal
        isOpen={showSuiteModal}
        onClose={() => { setShowSuiteModal(false); setSuiteForm({ name: '', parent_id: null }) }}
        title="新建套件"
        size="sm"
        footer={
          <>
            <button onClick={() => setShowSuiteModal(false)} className="btn-secondary">取消</button>
            <button
              onClick={() => createSuiteMutation.mutate(suiteForm)}
              disabled={!suiteForm.name.trim() || createSuiteMutation.isPending}
              className="btn-primary"
            >
              创建
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">套件名称</label>
            <input
              type="text"
              value={suiteForm.name}
              onChange={(e) => setSuiteForm((prev) => ({ ...prev, name: e.target.value }))}
              className="input-field"
              placeholder="输入套件名称"
            />
          </div>
          {newSuiteParentId && (
            <p className="text-sm text-gray-400">将创建为子套件</p>
          )}
        </div>
      </Modal>

      {/* Suite Edit Modal */}
      <Modal
        isOpen={showEditSuiteModal}
        onClose={() => { setShowEditSuiteModal(false); setEditSuite(null) }}
        title="编辑套件"
        size="sm"
        footer={
          <>
            <button onClick={() => { setShowEditSuiteModal(false); setEditSuite(null) }} className="btn-secondary">取消</button>
            <button
              onClick={() => updateSuiteMutation.mutate({ id: editSuite.id, name: editSuite.name })}
              disabled={!editSuite?.name?.trim() || updateSuiteMutation.isPending}
              className="btn-primary"
            >
              {updateSuiteMutation.isPending ? '保存中...' : '保存'}
            </button>
          </>
        }
      >
        {editSuite && (
          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">套件名称</label>
              <input
                type="text"
                value={editSuite.name}
                onChange={(e) => setEditSuite((prev) => ({ ...prev, name: e.target.value }))}
                className="input-field"
                placeholder="输入套件名称"
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Import Modal */}
      <Modal
        isOpen={showImportModal}
        onClose={() => { setShowImportModal(false); setImportFile(null) }}
        title="导入用例"
        size="sm"
        footer={
          <>
            <button onClick={() => setShowImportModal(false)} className="btn-secondary">取消</button>
            <button
              onClick={handleImport}
              disabled={!importFile || importMutation.isPending}
              className="btn-primary"
            >
              {importMutation.isPending ? '导入中...' : '开始导入'}
            </button>
          </>
        }
      >
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">选择文件</label>
          <input
            type="file"
            accept=".csv,.xlsx,.json"
            onChange={(e) => setImportFile(e.target.files[0])}
            className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
          />
          <p className="text-xs text-gray-400 mt-2">支持 CSV, Excel, JSON 格式</p>
        </div>
      </Modal>

      {/* AI Generate Modal */}
      <AIGenerateModal
        isOpen={showAIGenerate}
        onClose={() => setShowAIGenerate(false)}
        suites={suites}
        suiteId={selectedSuite || ''}
        supplementMode={false}
      />

      {/* AI Supplement Modal */}
      <AIGenerateModal
        isOpen={showAISupplement}
        onClose={() => setShowAISupplement(false)}
        suites={suites}
        suiteId={selectedSuite || ''}
        supplementMode={true}
      />

      {/* Add To Iteration Modal */}
      <AddToIterationModal
        isOpen={showAddToIterationModal}
        onClose={() => { setShowAddToIterationModal(false); setSelectedCaseIds([]) }}
        selectedCaseIds={selectedCaseIds}
      />
    </div>
  )
}
