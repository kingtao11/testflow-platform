import { useState } from 'react'

export default function StepEditor({ value = [], onChange }) {
  const addStep = () => {
    onChange([...value, { number: value.length + 1, action: '', expected: '' }])
  }

  const removeStep = (index) => {
    const updated = value.filter((_, i) => i !== index).map((s, i) => ({ ...s, number: i + 1 }))
    onChange(updated)
  }

  const updateStep = (index, field, val) => {
    const updated = value.map((s, i) => (i === index ? { ...s, [field]: val } : s))
    onChange(updated)
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="block text-sm font-medium text-gray-700">测试步骤</label>
        <button
          type="button"
          onClick={addStep}
          className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
        >
          + 添加步骤
        </button>
      </div>
      <div className="space-y-2">
        {value.length === 0 && (
          <p className="text-sm text-gray-400 py-4 text-center border-2 border-dashed border-gray-200 rounded-lg">
            暂无步骤，点击"添加步骤"开始
          </p>
        )}
        {value.map((step, idx) => (
          <div key={idx} className="flex gap-2 items-start p-3 bg-gray-50 rounded-lg">
            <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold mt-2 flex-shrink-0">
              {step.number || idx + 1}
            </span>
            <div className="flex-1 space-y-2">
              <input
                type="text"
                placeholder="操作描述"
                value={step.action}
                onChange={(e) => updateStep(idx, 'action', e.target.value)}
                className="input-field"
              />
              <input
                type="text"
                placeholder="预期结果"
                value={step.expected}
                onChange={(e) => updateStep(idx, 'expected', e.target.value)}
                className="input-field"
              />
            </div>
            <button
              type="button"
              onClick={() => removeStep(idx)}
              className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors mt-1"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
