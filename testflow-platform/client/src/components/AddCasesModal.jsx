import { useState, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { caseAPI, suiteAPI, iterationAPI, userAPI } from '../api'
import { useToast } from '../context/ToastContext'
import Modal from './Modal'
import Tag from './Tag'
import Pagination from './Pagination'

export default function AddCasesModal({ isOpen, onClose, iterationId, iterationName }) {
  const { projectId = '1' } = useParams()
  const queryClient = useQueryClient()
  const toast = useToast()

  const [selectedSuite, setSelectedSuite] = useState('')  // '' means "all cases"
  const [selectedCases, setSelectedCases] = useState([])   // case IDs selected for adding
  const [searchKeyword, setSearchKeyword] = useState('')
  const [casePage, setCasePage] = useState(1)
  const [assigneeId, setAssigneeId] = useState('')

  // Fetch suites tree
  const { data: suitesData, isLoading: suitesLoading } = useQuery({
    queryKey: ['suites', projectId],
    queryFn: () => suiteAPI.list(projectId),
    enabled: isOpen,
  })
  const suites = suitesData?.data?.data || []

  // Fetch linked case IDs for this iteration (to mark as "already added")
  const { data: linkedData } = useQuery({
    queryKey: ['execution', projectId, iterationId],
    queryFn: () => iterationAPI.get(iterationId),
    enabled: isOpen,
  })
  // Get linked case IDs from iteration data
  const linkedCaseIds = useMemo(() => {
    const iteration = linkedData?.data?.data || linkedData?.data || {}
    const execList = linkedData?.data?.execution || []
    // We need to fetch execution list to get linked case IDs
    return new Set()  // Will be populated from case list filter
  }, [linkedData])

  // Fetch linked cases separately to get IDs
  const { data: execData } = useQuery({
    queryKey: ['execution-linked', iterationId],
    queryFn: () => caseAPI.list(projectId, { exclude_iteration: iterationId, limit: 999 }),
    enabled: isOpen,
  })
  // Cases NOT in this iteration = cases from exclude_iteration query
  // Cases IN this iteration = total cases - exclude_iteration cases
  const { data: allCasesData } = useQuery({
    queryKey: ['cases-all', projectId],
    queryFn: () => caseAPI.list(projectId, { limit: 999 }),
    enabled: isOpen,
  })

  // Compute linked case IDs
  const linkedIds = useMemo(() => {
    const allIds = new Set((allCasesData?.data?.data?.list || []).map(c => c.id))
    const excludeIds = new Set((execData?.data?.data?.list || []).map(c => c.id))
    // linkedIds = allIds - excludeIds
    const linked = new Set()
    allIds.forEach(id => {
      if (!excludeIds.has(id)) linked.add(id)
    })
    return linked
  }, [allCasesData, execData])

  // Build suite name map & count per suite
  const suiteNameMap = useMemo(() => {
    const map = {}
    const flatten = (list) => {
      list.forEach(s => {
        map[s.id] = s.name
        if (s.children) flatten(s.children)
      })
    }
    flatten(suites)
    return map
  }, [suites])

  // Build suite case count map (total + linked count per suite)
  const suiteCaseCounts = useMemo(() => {
    const allCases = allCasesData?.data?.data?.list || []
    const counts = {}  // { suiteId: { total: N, linked: M } }
    allCases.forEach(c => {
      if (!counts[c.suite_id]) counts[c.suite_id] = { total: 0, linked: 0 }
      counts[c.suite_id].total++
      if (linkedIds.has(c.id)) counts[c.suite_id].linked++
    })
    return counts
  }, [allCasesData, linkedIds])

  // Recursively get all suite IDs under a suite
  const getDescendantSuiteIds = useMemo(() => {
    const memo = {}
    const recurse = (suiteId) => {
      if (memo[suiteId]) return memo[suiteId]
      const ids = [suiteId]
      suites.forEach(s => {
        if (s.id === suiteId && s.children) {
          s.children.forEach(child => {
            ids.push(...recurse(child.id))
          })
        }
        // Also check deeper levels
        const findInChildren = (list) => {
          list.forEach(item => {
            if (item.id === suiteId && item.children) {
              item.children.forEach(child => ids.push(...recurse(child.id)))
            }
            if (item.children) findInChildren(item.children)
          })
        }
        findInChildren([s])
      })
      memo[suiteId] = ids
      return ids
    }
    return recurse
  }, [suites])

  // Fetch cases for current view (filtered by suite or keyword, exclude already linked)
  const caseFilters = useMemo(() => {
    const filters = {
      page: casePage,
      limit: 20,
    }
    if (selectedSuite) filters.suite_id = selectedSuite
    if (searchKeyword) filters.keyword = searchKeyword
    // Don't use exclude_iteration here - we want to show ALL cases, with linked ones grayed out
    return filters
  }, [selectedSuite, searchKeyword, casePage])

  const { data: casesData, isLoading: casesLoading } = useQuery({
    queryKey: ['cases-select', projectId, caseFilters],
    queryFn: () => caseAPI.list(projectId, caseFilters),
    enabled: isOpen,
  })

  const cases = casesData?.data?.data?.list || []
  const total = casesData?.data?.data?.pagination?.total || 0

  // Fetch project members for assignee dropdown
  const { data: usersData } = useQuery({
    queryKey: ['users', projectId],
    queryFn: () => userAPI.list(projectId),
    enabled: isOpen,
  })
  const members = usersData?.data?.data || []

  // Add cases mutation
  const addMutation = useMutation({
    mutationFn: (data) => iterationAPI.addCases(iterationId, data),
    onSuccess: (response) => {
      const added = response?.data?.data?.added || 0
      const skipped = selectedCases.length - added
      let msg = `已添加 ${added} 条用例`
      if (skipped > 0) msg += `（跳过 ${skipped} 条重复）`
      toast.success(msg)
      queryClient.invalidateQueries(['execution'])
      queryClient.invalidateQueries(['iteration'])
      queryClient.invalidateQueries(['cases'])
      setSelectedCases([])
      onClose()
    },
    onError: (err) => toast.error(err.response?.data?.error || '添加失败'),
  })

  // Handle checkbox toggle
  const toggleCase = (caseId, isLinked) => {
    if (isLinked) return  // Can't toggle linked cases
    setSelectedCases(prev =>
      prev.includes(caseId) ? prev.filter(id => id !== caseId) : [...prev, caseId]
    )
  }

  // Handle suite checkbox (select all cases in suite)
  const toggleSuite = (suiteId) => {
    const descendantIds = getDescendantSuiteIds(suiteId)
    // Get all case IDs in these suites that are NOT already linked
    const allCasesList = allCasesData?.data?.data?.list || []
    const suiteCases = allCasesList.filter(c =>
      descendantIds.includes(c.suite_id) && !linkedIds.has(c.id)
    )
    const suiteCaseIds = suiteCases.map(c => c.id)

    // Check if all are already selected → deselect, else select all
    const allSelected = suiteCaseIds.every(id => selectedCases.includes(id))
    if (allSelected) {
      setSelectedCases(prev => prev.filter(id => !suiteCaseIds.includes(id)))
    } else {
      setSelectedCases(prev => [...new Set([...prev, ...suiteCaseIds])])
    }
  }

  // Count selected cases (new vs already linked)
  const newSelectedCount = selectedCases.filter(id => !linkedIds.has(id)).length
  const linkedSelectedCount = selectedCases.filter(id => linkedIds.has(id)).length

  // Select all on current page (non-linked only)
  const toggleAllPage = () => {
    const pageUnlinked = cases.filter(c => !linkedIds.has(c.id)).map(c => c.id)
    const allPageSelected = pageUnlinked.every(id => selectedCases.includes(id))
    if (allPageSelected) {
      setSelectedCases(prev => prev.filter(id => !pageUnlinked.includes(id)))
    } else {
      setSelectedCases(prev => [...new Set([...prev, ...pageUnlinked])])
    }
  }

  // Handle confirm add
  const handleConfirm = () => {
    if (newSelectedCount === 0) return
    addMutation.mutate({
      case_ids: selectedCases,
      assignee_id: assigneeId || null,
    })
  }

  // Suite tree node for AddCasesModal (with checkbox + linked count)
  const SuiteCheckNode = ({ suite, depth = 0 }) => {
    const hasChildren = suite.children && suite.children.length > 0
    const counts = suiteCaseCounts[suite.id] || { total: 0, linked: 0 }
    const allSelected = (() => {
      const descendantIds = getDescendantSuiteIds(suite.id)
      const allCasesList = allCasesData?.data?.data?.list || []
      const suiteCases = allCasesList.filter(c =>
        descendantIds.includes(c.suite_id) && !linkedIds.has(c.id)
      )
      return suiteCases.length > 0 && suiteCases.every(c => selectedCases.includes(c.id))
    })()

    return (
      <div>
        <div
          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md cursor-pointer text-sm group ${
            selectedSuite === suite.id
              ? 'bg-indigo-50 text-indigo-700 font-medium'
              : 'text-gray-700 hover:bg-gray-100'
          }`}
          onClick={() => { setSelectedSuite(suite.id); setCasePage(1) }}
        >
          <input
            type="checkbox"
            checked={allSelected}
            onChange={() => toggleSuite(suite.id)}
            className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
          />
          {hasChildren ? (
            <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          ) : (
            <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
              <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
            </svg>
          )}
          <span className="truncate flex-1">{suite.name}</span>
          {counts.total > 0 && (
            <span className="text-xs text-gray-400 bg-gray-200 rounded px-1">
              {counts.linked}/{counts.total}
            </span>
          )}
        </div>
        {hasChildren && (
          <div className="ml-4 border-l border-gray-200 pl-2">
            {suite.children.map(child => (
              <SuiteCheckNode key={child.id} suite={child} depth={depth + 1} />
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`关联用例到 ${iterationName || '迭代'}`}
      size="xl"
    >
      <div className="flex gap-4 min-h-[400px]">
        {/* Left: Suite Tree */}
        <div className="w-[40%] bg-gray-50 rounded-lg p-4 overflow-y-auto">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">套件选择</h3>

          {/* "All cases" option */}
          <div
            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md cursor-pointer text-sm ${
              selectedSuite === ''
                ? 'bg-indigo-50 text-indigo-700 font-medium'
                : 'text-gray-700 hover:bg-gray-100'
            }`}
            onClick={() => { setSelectedSuite(''); setCasePage(1) }}
          >
            <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
            </svg>
            <span>全部用例</span>
          </div>

          {suitesLoading ? (
            <p className="text-sm text-gray-400 text-center py-4">加载中...</p>
          ) : suites.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">暂无套件</p>
          ) : (
            <div className="space-y-0.5">
              {suites.map(suite => (
                <SuiteCheckNode key={suite.id} suite={suite} />
              ))}
            </div>
          )}
        </div>

        {/* Right: Case Selection List */}
        <div className="flex-1 p-4">
          {/* Search */}
          <div className="flex gap-2 mb-3">
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => { setSearchKeyword(e.target.value); setCasePage(1) }}
              placeholder="搜索标题或编号..."
              className="input-field flex-1"
            />
          </div>

          {/* Case list */}
          {casesLoading ? (
            <p className="text-sm text-gray-400 text-center py-8">加载中...</p>
          ) : cases.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-8">该套件下暂无用例</p>
          ) : (
            <>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200">
                    <th className="w-12 px-2 py-2">
                      <input
                        type="checkbox"
                        onChange={toggleAllPage}
                        checked={cases.filter(c => !linkedIds.has(c.id)).every(c => selectedCases.includes(c.id)) && cases.filter(c => !linkedIds.has(c.id)).length > 0}
                        className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-2 py-2 w-16">编号</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-2 py-2">标题</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-2 py-2 w-20">优先级</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-2 py-2 w-24">套件</th>
                    <th className="text-left text-xs font-medium text-gray-500 uppercase px-2 py-2 w-24">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {cases.map(c => {
                    const isLinked = linkedIds.has(c.id)
                    return (
                      <tr key={c.id} className={`transition-colors ${isLinked ? 'opacity-50 cursor-default' : 'hover:bg-gray-50'}`}>
                        <td className="px-2 py-2">
                          <input
                            type="checkbox"
                            disabled={isLinked}
                            checked={isLinked || selectedCases.includes(c.id)}
                            onChange={() => toggleCase(c.id, isLinked)}
                            className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                          />
                        </td>
                        <td className="px-2 py-2 text-sm text-gray-400">{c.case_number || c.id}</td>
                        <td className="px-2 py-2 text-sm text-gray-900 font-medium">{c.title}</td>
                        <td className="px-2 py-2"><Tag>{c.priority}</Tag></td>
                        <td className="px-2 py-2 text-sm text-gray-500">{suiteNameMap[c.suite_id] || '-'}</td>
                        <td className="px-2 py-2">
                          {isLinked ? (
                            <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium bg-indigo-100 text-indigo-700 rounded">
                              ✓ 已添加
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400">待添加</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <Pagination
                current={casePage}
                total={Math.ceil(total / 20) || 1}
                totalItems={total}
                onChange={(p) => setCasePage(p)}
              />
            </>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="mt-4 pt-4 border-t border-gray-200 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <div className="text-sm text-gray-600">
            已选择 <span className="text-indigo-600 font-medium">{newSelectedCount}</span> 条用例
            {linkedSelectedCount > 0 && (
              <span className="text-xs text-gray-400 ml-1">（其中 {linkedSelectedCount} 条已添加，将跳过）</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-gray-700">执行人:</label>
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="select-field w-28"
            >
              <option value="">未分配</option>
              {members.map(m => (
                <option key={m.id} value={m.id}>{m.display_name || m.username}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="btn-secondary">取消</button>
          <button
            onClick={handleConfirm}
            disabled={newSelectedCount === 0 || addMutation.isPending}
            className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {addMutation.isPending ? '添加中...' : '确认添加'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
