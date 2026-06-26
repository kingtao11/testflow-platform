import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { smtpConfigAPI } from '../api'
import { useToast } from '../context/ToastContext'

const SMTP_PRESETS = {
  qq: { host: 'smtp.qq.com', port: 465, secure: true, label: 'QQ邮箱', hint: 'QQ邮箱需使用授权码而非登录密码，请在QQ邮箱设置中生成授权码', dailyLimit: '约500封/天' },
  163: { host: 'smtp.163.com', port: 465, secure: true, label: '163邮箱', hint: '网易邮箱，需在邮箱设置中开启SMTP服务', dailyLimit: '约200封/天' },
  gmail: { host: 'smtp.gmail.com', port: 465, secure: true, label: 'Gmail', hint: '需使用App Password，请在Google账户设置中生成', dailyLimit: '约500封/天' },
  outlook: { host: 'smtp.office365.com', port: 587, secure: false, label: 'Outlook/Hotmail', hint: '微软邮箱，使用STARTTLS加密', dailyLimit: '约300封/天' },
  custom: { host: '', port: 465, secure: true, label: '自定义', hint: '', dailyLimit: '' },
}

export default function SmtpConfig() {
  const queryClient = useQueryClient()
  const toast = useToast()

  const { data: configData, isLoading } = useQuery({
    queryKey: ['smtp-config'],
    queryFn: () => smtpConfigAPI.get(),
  })

  const config = configData?.data?.data || {}

  const [form, setForm] = useState(null)
  const [testStatus, setTestStatus] = useState(null) // null | 'testing' | 'success' | 'failed'
  const [testError, setTestError] = useState('')

  const currentForm = form || {
    smtp_provider: config.smtp_provider || 'qq',
    smtp_host: config.smtp_host || SMTP_PRESETS.qq.host,
    smtp_port: config.smtp_port || 465,
    smtp_secure: config.smtp_secure !== false,
    smtp_user: config.smtp_user || '',
    smtp_password: '',
    smtp_from_name: config.smtp_from_name || 'TestFlow 测试平台',
  }

  const currentPreset = SMTP_PRESETS[currentForm.smtp_provider] || SMTP_PRESETS.custom
  const isCustom = currentForm.smtp_provider === 'custom'

  const updateMutation = useMutation({
    mutationFn: (data) => smtpConfigAPI.update(data),
    onSuccess: () => {
      queryClient.invalidateQueries(['smtp-config'])
      setForm(null)
      toast.success('邮件配置已保存')
    },
    onError: (err) => toast.error(err.response?.data?.error || '保存失败'),
  })

  const handleProviderChange = (provider) => {
    const preset = SMTP_PRESETS[provider]
    setForm({
      ...currentForm,
      smtp_provider: provider,
      smtp_host: preset.host,
      smtp_port: preset.port,
      smtp_secure: preset.secure,
    })
    setTestStatus(null)
  }

  const handleChange = (key, value) => {
    setForm({ ...currentForm, [key]: value })
  }

  const handleSave = () => {
    updateMutation.mutate(currentForm)
  }

  const handleReset = () => {
    setForm(null)
    setTestStatus(null)
  }

  const handleTestConnection = async () => {
    setTestStatus('testing')
    setTestError('')
    try {
      const result = await smtpConfigAPI.testConnection(currentForm)
      if (result.data?.success) {
        setTestStatus('success')
      } else {
        setTestStatus('failed')
        setTestError(result.data?.data?.error || result.data?.error || '连接失败')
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
      <h1 className="text-xl font-semibold text-gray-900">邮件配置</h1>

      {/* Provider Selection */}
      <div className="card p-6 space-y-5">
        <h2 className="text-base font-medium text-gray-800 border-b border-gray-200 pb-2">邮箱提供商</h2>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">选择邮箱提供商</label>
          <select
            value={currentForm.smtp_provider}
            onChange={(e) => handleProviderChange(e.target.value)}
            className="select-field"
          >
            {Object.entries(SMTP_PRESETS).map(([key, preset]) => (
              <option key={key} value={key}>{preset.label}</option>
            ))}
          </select>
        </div>

        {currentPreset.hint && (
          <div className={`text-xs px-3 py-2 rounded-lg ${currentForm.smtp_provider === 'qq' ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700'}`}>
            {currentPreset.hint}
          </div>
        )}
      </div>

      {/* Server Config */}
      <div className="card p-6 space-y-5">
        <h2 className="text-base font-medium text-gray-800 border-b border-gray-200 pb-2">服务器配置</h2>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">SMTP 服务器</label>
            <input
              value={currentForm.smtp_host}
              onChange={(e) => handleChange('smtp_host', e.target.value)}
              className="input-field"
              readOnly={!isCustom && currentForm.smtp_host}
              placeholder="smtp.qq.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">端口</label>
            <input
              type="number"
              value={currentForm.smtp_port}
              onChange={(e) => handleChange('smtp_port', parseInt(e.target.value) || 465)}
              className="input-field"
              readOnly={!isCustom}
              placeholder="465"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={currentForm.smtp_secure}
            onChange={(e) => handleChange('smtp_secure', e.target.checked)}
            className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
            disabled={!isCustom}
          />
          <label className="text-sm text-gray-700">使用 SSL/TLS 加密</label>
        </div>
      </div>

      {/* Sender Account */}
      <div className="card p-6 space-y-5">
        <h2 className="text-base font-medium text-gray-800 border-b border-gray-200 pb-2">发件账号</h2>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">发件邮箱</label>
          <input
            type="email"
            value={currentForm.smtp_user}
            onChange={(e) => handleChange('smtp_user', e.target.value)}
            className="input-field"
            placeholder="testflow@qq.com"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">密码 / 授权码</label>
          <div className="flex gap-2">
            <input
              type="password"
              value={currentForm.smtp_password}
              onChange={(e) => handleChange('smtp_password', e.target.value)}
              className="input-field flex-1"
              placeholder={config.smtp_password_set ? `已设置 (${config.smtp_password_masked})` : '输入密码或授权码'}
            />
            <button
              onClick={handleTestConnection}
              disabled={testStatus === 'testing'}
              className="btn-secondary whitespace-nowrap"
            >
              {testStatus === 'testing' ? '测试中...' : '测试连接'}
            </button>
          </div>
          {testStatus === 'success' && <p className="text-sm text-green-600 mt-1">SMTP 连接成功</p>}
          {testStatus === 'failed' && <p className="text-sm text-red-600 mt-1">连接失败：{testError}</p>}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">发件人名称</label>
          <input
            value={currentForm.smtp_from_name}
            onChange={(e) => handleChange('smtp_from_name', e.target.value)}
            className="input-field"
            placeholder="TestFlow 测试平台"
          />
        </div>
      </div>

      {/* Notes */}
      <div className="card p-6 space-y-3">
        <h2 className="text-base font-medium text-gray-800 border-b border-gray-200 pb-2">注意事项</h2>
        <div className="text-xs text-gray-500 space-y-1">
          {currentPreset.dailyLimit && <p>· {currentPreset.label}日发送上限{currentPreset.dailyLimit}</p>}
          <p>· 公共SMTP邮件可能被企业邮箱归为垃圾邮件</p>
          <p>· 建议企业用户选择"自定义"对接企业SMTP服务器</p>
          <p>· SMTP配置修改后立即生效，无需重启服务</p>
        </div>
      </div>

      {/* Actions */}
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
    </div>
  )
}
