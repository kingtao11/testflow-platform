import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { aiConfigAPI } from '../api'
import { useToast } from '../context/ToastContext'
import { useParams } from 'react-router-dom'
import KBManager from '../components/KBManager'

const PROVIDERS = [
  { key: 'deepseek', label: 'DeepSeek', endpoint: 'https://api.deepseek.com/v1/chat/completions', model: 'deepseek-chat' },
  { key: 'openai', label: 'OpenAI', endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o' },
  { key: 'qwen', label: '通义千问 (Qwen)', endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', model: 'qwen-plus' },
  { key: 'custom', label: '自定义 (OpenAI 兼容)', endpoint: '', model: '' },
]

const TABS = [
  { key: 'model', label: '模型配置', icon: '⚙️' },
  { key: 'quota', label: '配额管理', icon: '📊' },
  { key: 'knowledge', label: '知识库', icon: '📚' },
]

export default function AIConfigPage() {
  const { projectId } = useParams()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [activeTab, setActiveTab] = useState('model')

  const { data: configData, isLoading } = useQuery({
    queryKey: ['ai-config'],
    queryFn: () => aiConfigAPI.get(),
  })

  const config = configData?.data?.data || {}

  const [form, setForm] = useState(null)
  const [testStatus, setTestStatus] = useState(null)
  const [testError, setTestError] = useState('')

  const currentForm = form || {
    model_provider: config.model_provider || 'deepseek',
    api_endpoint: config.api_endpoint || '',
    api_key: '',
    model_name: config.model_name || '',
    temperature: config.temperature || 0.3,
    max_tokens: config.max_tokens || 4096,
    daily_limit_per_user: config.daily_limit_per_user || 20,
    monthly_token_budget: config.monthly_token_budget || 500000,
    max_cases_per_request: config.max_cases_per_request || 50,
  }

  const updateMutation = useMutation({
    mutationFn: (data) => aiConfigAPI.update(data),
    onSuccess: () => {
      queryClient.invalidateQueries(['ai-config'])
      setForm(null)
      toast.success('AI 配置已保存')
    },
    onError: (err) => toast.error(err.response?.data?.error || '保存失败'),
  })

  const handleProviderChange = (provider) => {
    const providerConfig = PROVIDERS.find(p => p.key === provider)
    setForm({
      ...currentForm,
      model_provider: provider,
      api_endpoint: providerConfig?.endpoint || currentForm.api_endpoint,
      model_name: providerConfig?.model || currentForm.model_name,
    })
  }

  const handleChange = (key, value) => {
    setForm({ ...currentForm, [key]: value })
  }

  const handleSave = () => {
    updateMutation.mutate(currentForm)
  }

  const handleReset = () => {
    setForm(null)
  }

  const handleTestConnection = async () => {
    setTestStatus('testing')
    setTestError('')
    try {
      const result = await aiConfigAPI.testConnection(currentForm)
      if (result.data?.success) {
        setTestStatus('success')
      } else {
        setTestStatus('failed')
        setTestError(result.data?.data?.error || '连接失败')
      }
    } catch (err) {
      setTestStatus('failed')
      setTestError(err.response?.data?.error || err.message || '连接失败')
    }
  }

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div></div>
  }

  const isModified = form !== null

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <h1 className="text-xl font-semibold text-gray-900">AI 配置</h1>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
        {TABS.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
              activeTab === tab.key
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* Tab: Model Config */}
      {activeTab === 'model' && (
        <div className="card p-6 space-y-5">
          <h2 className="text-base font-medium text-gray-800 border-b border-gray-200 pb-2">模型配置</h2>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">模型提供商</label>
              <select
                value={currentForm.model_provider}
                onChange={e => handleProviderChange(e.target.value)}
                className="select-field"
              >
                {PROVIDERS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">模型名称</label>
              <input
                value={currentForm.model_name}
                onChange={e => handleChange('model_name', e.target.value)}
                className="input-field"
                placeholder="deepseek-chat"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">API 地址</label>
            <input
              value={currentForm.api_endpoint}
              onChange={e => handleChange('api_endpoint', e.target.value)}
              className="input-field"
              placeholder="https://api.deepseek.com/v1/chat/completions"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">API Key</label>
            <div className="flex gap-2">
              <input
                type="password"
                value={currentForm.api_key}
                onChange={e => handleChange('api_key', e.target.value)}
                className="input-field flex-1"
                placeholder={config.api_key_set ? `已设置 (${config.api_key_masked})` : '输入 API Key'}
              />
              <button
                onClick={handleTestConnection}
                disabled={testStatus === 'testing'}
                className="btn-secondary whitespace-nowrap"
              >
                {testStatus === 'testing' ? '测试中...' : '测试连接'}
              </button>
            </div>
            {testStatus === 'success' && <p className="text-sm text-green-600 mt-1">✓ 连接成功</p>}
            {testStatus === 'failed' && <p className="text-sm text-red-600 mt-1">✗ 连接失败：{testError}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">温度 (Temperature)</label>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={currentForm.temperature}
                  onChange={e => handleChange('temperature', parseFloat(e.target.value))}
                  className="flex-1"
                />
                <span className="text-sm text-gray-600 w-8 text-right">{currentForm.temperature}</span>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">最大 Token</label>
              <input
                type="number"
                value={currentForm.max_tokens}
                onChange={e => handleChange('max_tokens', parseInt(e.target.value) || 4096)}
                className="input-field"
              />
            </div>
          </div>
        </div>
      )}

      {/* Tab: Quota */}
      {activeTab === 'quota' && (
        <div className="card p-6 space-y-5">
          <h2 className="text-base font-medium text-gray-800 border-b border-gray-200 pb-2">额度管理</h2>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">每用户每日上限</label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  value={currentForm.daily_limit_per_user}
                  onChange={e => handleChange('daily_limit_per_user', parseInt(e.target.value) || 20)}
                  className="input-field"
                />
                <span className="text-sm text-gray-500 whitespace-nowrap">次/天</span>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">每月 Token 预算</label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  value={currentForm.monthly_token_budget}
                  onChange={e => handleChange('monthly_token_budget', parseInt(e.target.value) || 500000)}
                  className="input-field"
                />
                <span className="text-sm text-gray-500 whitespace-nowrap">Token/月</span>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">单次最大生成数</label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  value={currentForm.max_cases_per_request}
                  onChange={e => handleChange('max_cases_per_request', parseInt(e.target.value) || 50)}
                  className="input-field"
                />
                <span className="text-sm text-gray-500 whitespace-nowrap">条</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Knowledge Base */}
      {activeTab === 'knowledge' && (
        <div className="card p-6">
          <KBManager projectId={projectId} />
        </div>
      )}

      {/* Actions — only show for model/quota tabs */}
      {activeTab !== 'knowledge' && (
        <div className="flex justify-end gap-3">
          {isModified && (
            <button onClick={handleReset} className="btn-secondary">重置</button>
          )}
          <button
            onClick={handleSave}
            disabled={updateMutation.isPending}
            className="btn-primary"
          >
            {updateMutation.isPending ? '保存中...' : '保存配置'}
          </button>
        </div>
      )}
    </div>
  )
}
