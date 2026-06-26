# 测试迭代关联用例 — UI 设计规范

> **设计日期**：2026-06-22  
> **设计师**：UI Designer  
> **所属功能**：Iteration Case Link  
> **设计基准**：TestFlow 现有 Tailwind + 自定义组件体系  
> **配套文档**：Feature-Spec-Iteration-CaseLink.md

---

## 1. 设计系统继承

本功能严格继承现有平台设计语言，不引入新 Token 或新组件类。

| 继承项 | 现有规范 | 本功能使用方式 |
|--------|---------|---------------|
| 主色调 | Indigo-600 (`btn-primary`) | 确认添加按钮、选中态、关联标记 |
| 卡片 | `.card` + `p-6` + `rounded-xl` | 关联弹窗内各区块外框 |
| 弹窗 | `Modal.jsx` (size: sm/md/lg/xl) | 关联弹窗用 `size="xl"`，迭代选择弹窗用 `size="md"` |
| 输入框 | `.input-field` / `.select-field` | 执行人下拉、搜索筛选 |
| 按钮 | `.btn-primary` / `.btn-secondary` / `.btn-xs` / `.btn-sm` | 确认添加、取消、移除、关联 |
| Toast | `useToast()` 全局提示 | 关联成功/失败/移除反馈 |
| 标签 | `Tag.jsx` (语义色) | 优先级 P0-P3、执行状态、已添加标记 |
| 套件树 | `SuiteTree.jsx` | 在 AddCasesModal 中复用，增加勾选逻辑 |
| 字号层级 | h1=20px / h2=18px / body=14px | 遵循现有层级 |
| 间距节奏 | `space-y-6` / `gap-4` / `p-6` | 遵循现有间距 |

**新增状态标签 Token**：

| Token | 用途 | 值 |
|-------|------|-----|
| `tag-linked` | 已关联标记 | `bg-indigo-100 text-indigo-700`（复用 Tag.jsx 的 indigo 语义色） |
| `tag-pending-link` | 待关联标记 | `bg-gray-100 text-gray-500` |

---

## 2. 页面级 UI 设计

### 2.1 执行页面 — 新增「+ 关联用例」按钮

**位置**：Header 区域，迭代名称右侧。

**变更点**：在 `Execution.jsx` 的 header `flex` 行中，迭代名称后面追加「关联用例」按钮。

```
现有：
  [迭代名称 Sprint 12]  ──────  [2026-06-01 ~ 至今]

新增后：
  [迭代名称 Sprint 12]  ──  [+ 关联用例]  ──  [2026-06-01 ~ 至今]
```

**按钮规格**：

| 属性 | 值 |
|------|-----|
| 类名 | `btn-secondary btn-sm` + `inline-flex items-center gap-1.5` |
| 图标 | SVG plus-circle icon (18×18, stroke, indigo-500) |
| 文字 | "+ 关联用例" |
| 禁用态 | 迭代状态为 `completed` 时可选禁用（需求文档允许向已完成迭代补充用例，故默认不禁用） |
| 点击 | 打开 AddCasesModal 弹窗 |

**按钮 SVG 图标**：
```svg
<svg class="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" 
        d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z"/>
</svg>
```

---

### 2.2 执行页面 — 用例表格新增 checkbox 列和操作变更

**变更点**：在执行表格左侧新增 checkbox 列，操作列新增「移除」按钮。

**表头变更**：

```
现有：
  [#] | 标题 | 优先级 | 经办人 | 状态 | 备注 | 操作(通过/失败/阻塞/跳过/Bug/备注)

新增后：
  [☐] | [#] | 标题 | 优先级 | 经办人 | 状态 | 备注 | 操作(通过/失败/阻塞/跳过/Bug/备注 | 移除)
```

**Checkbox 列规格**：

| 属性 | 值 |
|------|-----|
| 宽度 | `w-12` |
| 表头 | 全选 checkbox (`w-4 h-4 rounded`) |
| 每行 | 单行 checkbox (`w-4 h-4 rounded border-gray-300 text-indigo-600`) |
| 选中态 | `text-indigo-600 focus:ring-indigo-500` |
| 全选逻辑 | 全选/取消全选，仅影响当前页数据 |

**移除按钮规格**：

| 属性 | 值 |
|------|-----|
| 类名 | `btn-xs bg-gray-100 text-gray-600 rounded hover:bg-red-50 hover:text-red-600` |
| 文字 | "移除" |
| 点击 | 弹出确认弹窗（见 2.4） |
| 位置 | 操作列最右侧，与现有操作按钮组并列 |

**经办人列 — 内联编辑（P1）**：

| 属性 | 值 |
|------|-----|
| 默认态 | `text-sm text-gray-600` 显示经办人姓名，悬停时 `bg-gray-50 rounded px-1 cursor-pointer` |
| 点击态 | 变为 `<select>` 下拉（项目成员列表），`select-field w-24` |
| 失焦保存 | 选择后失焦自动调用 `PUT /iterations/:id/cases/:caseId` API |
| 未分配 | 显示 "未分配" `text-sm text-gray-400 italic` |
| 加载态 | 经办人文字旁显示小型 spinner `w-3 h-3 animate-spin` |

---

### 2.3 执行页面 — 批量操作栏

**触发条件**：勾选 ≥1 条用例后，表格上方浮现批量操作栏。

```
┌── 批量操作栏 ────────────────────────────────────────────┐
│  已选 3 条  |  [分配执行人 ▾]  [批量移除]  |  [取消选择] │
│  bg-indigo-50 border border-indigo-200 rounded-lg p-3    │
│  固定在表格上方，不随滚动消失                              │
└───────────────────────────────────────────────────────────┘
```

**批量操作栏规格**：

| 元素 | 样式 | 说明 |
|------|------|------|
| 计数 | `text-sm font-medium text-indigo-700` | "已选 N 条" |
| 分配执行人 | `btn-secondary btn-sm` + 下拉箭头 | 点击弹出小型下拉菜单（项目成员列表），选择后批量调用 `batch-assign` API |
| 批量移除 | `btn-xs bg-red-100 text-red-700 rounded hover:bg-red-200` | 点击弹出确认弹窗 |
| 取消选择 | `text-sm text-gray-500 hover:text-gray-700` | 清空所有勾选 |
| 容器 | `bg-indigo-50 border border-indigo-200 rounded-lg p-3` | 与表格间距 `mb-4` |

**分配执行人下拉菜单**：

```
┌── 下拉菜单 ────────────────┐
│  张三 (admin)              │  ← hover: bg-gray-50
│  李四 (member)             │
│  王五 (member)             │
│  ───────────────────────── │
│  清除分配                  │  ← text-gray-400
└────────────────────────────┘
  max-h-48 overflow-y-auto
  bg-white rounded-lg shadow-lg border border-gray-200
```

---

### 2.4 移除确认弹窗

**弹窗规格**：

| 属性 | 值 |
|------|-----|
| 组件 | `Modal.jsx` |
| 尺寸 | `size="sm"` (max-w-md = 448px) |
| 标题 | "移除用例" |
| 内容 | 单条移除: "确定将「{用例标题}」从当前迭代移除？执行记录将保留。" |
| 内容 | 批量移除: "确定将选中的 {N} 条用例从当前迭代移除？执行记录将保留。" |
| 底栏 | `[取消]` btn-secondary + `[确认移除]` btn-primary (bg-red-600 text-white) |

```
┌── 移除确认 ─────────────────────────────────────────┐
│                                                       │
│  ⚠ icon: exclamation-triangle amber-500 w-8 h-8     │
│                                                       │
│  确定将「登录验证」从当前迭代移除？                    │
│  执行记录将保留。                                     │
│                                                       │
│              [取消]  [确认移除]                        │
└───────────────────────────────────────────────────────┘
```

---

## 3. AddCasesModal — 关联用例弹窗（核心组件）

**弹窗规格**：

| 属性 | 值 |
|------|-----|
| 组件 | `Modal.jsx` (复用现有) |
| 尺寸 | `size="xl"` (max-w-4xl = 896px) |
| 标题 | "关联用例到 {迭代名称}" |
| 内部布局 | 左右分栏：左侧套件树(40%) + 右侧用例列表(60%) |
| 底栏 | `[取消]` btn-secondary + `[确认添加]` btn-primary |

### 3.1 弹窗整体布局

```
┌── 关联用例到 Sprint 12 ──────────────────────────────────────────┐
│                                                                    │
│  ┌── 套件树 (40%) ───────────┐  ┌── 用例选择 (60%) ─────────────┐ │
│  │                            │  │                                │ │
│  │  ▼ 全部用例                │  │  搜索: [___________] 🔍       │ │
│  │    ▼ 登录模块              │  │                                │ │
│  │      登录验证  [3/5]       │  │  ☐ TC-001  登录验证    P0     │ │
│  │      注册流程  [1/4]       │  │  ☑ TC-002  正常登录    P1  ✓  │ │
│  │    ▼ 支付模块              │  │  ☐ TC-003  异常登录    P2     │ │
│  │      支付流程  [0/6]       │  │  ☐ TC-004  密码重置    P1     │ │
│  │                            │  │  ☐ TC-005  验证码登录  P2     │ │
│  │                            │  │                                │ │
│  │                            │  │  ─── Pagination ───            │ │
│  │                            │  │                                │ │
│  └────────────────────────────┘  └────────────────────────────────┘ │
│                                                                    │
│  ─── 底部操作区 ─────────────────────────────────────────────────── │
│  已选择 2 条用例（其中 1 条已添加，将跳过）                        │
│  执行人: [未分配 ▾]                                               │
│                              [取消]  [确认添加]                    │
└────────────────────────────────────────────────────────────────────┘
```

### 3.2 左侧 — 套件树面板

**面板规格**：

| 属性 | 值 |
|------|-----|
| 宽度 | `w-[40%]` 或 `flex-[0_0_40%]` |
| 背景 | `bg-gray-50 rounded-lg` |
| 内边距 | `p-4` |
| 高度 | 弹窗内容区高度自适应 |

**套件树设计**：

复用现有 `SuiteTree.jsx`，但**新增勾选逻辑和关联计数**。关键变更：

| 交互 | 设计 | 说明 |
|------|------|------|
| 树顶部 | 「全部用例」选项行 | `flex items-center gap-1 px-2 py-1.5 rounded-md cursor-pointer text-sm text-gray-700 hover:bg-gray-100`，点击后右侧展示项目所有用例 |
| 节点勾选 | 套件名左侧新增 checkbox | `w-4 h-4 rounded`，勾选后递归选中该套件+所有子套件下全部用例 |
| 关联计数 | 套件名右侧 `3/5` 标签 | `text-xs text-gray-400`，格式 `已关联数/总用例数` |
| 选中高亮 | `bg-indigo-50 text-indigo-700 font-medium` | 与现有 SuiteTree 一致 |
| 搜索过滤 | 树面板顶部搜索框（可选 P1） | `.input-field` + 搜索图标，按名称过滤套件节点 |

**「全部用例」行**：
```
  ☐ 全部用例
     text-sm font-medium text-gray-700
     hover:bg-indigo-50
     选中态: bg-indigo-50 text-indigo-700 font-medium
```

**套件节点行（增强版）**：
```
  ☐  📁 登录模块  [3/5]
     checkbox  folder-icon  suite-name  count-tag
```

| 元素 | 样式 |
|------|------|
| Checkbox | `w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500` |
| 文件夹图标 | 复用 SuiteTree 现有 `w-4 h-4 text-amber-500` SVG |
| 套件名 | `truncate flex-1 text-sm` |
| 计数标签 | `text-xs text-gray-400 bg-gray-200 rounded px-1` |
| 勾选态 | checkbox `checked` + 文字 `text-indigo-700` |

### 3.3 右侧 — 用例选择列表

**面板规格**：

| 属性 | 值 |
|------|-----|
| 宽度 | `flex-1`（占剩余 60%） |
| 背景 | 白色，无额外背景色 |
| 内边距 | `p-4` |
| 分隔 | 与左侧树面板间距 `gap-4`，中间 `border-r border-gray-200` 可选 |

**搜索栏**：

```
┌── 搜索 ────────────────────────────────┐
│  [搜索标题或编号...]  🔍  btn-secondary │
│  .input-field flex-1                    │
│  placeholder: "搜索标题或编号..."       │
└─────────────────────────────────────────┘
  mb-3
```

**用例列表表头**：

```
  ☐ | 编号 | 标题 | 优先级 | 套件 | 状态
  表头全选 checkbox + 标准列
```

| 列 | 宽度 | 说明 |
|----|------|------|
| ☐ | `w-12` | 全选/取消全选 checkbox |
| 编号 | `w-16` | case_number，`text-sm text-gray-400` |
| 标题 | `flex-1` | 用例标题，`text-sm text-gray-900 font-medium` |
| 优先级 | `w-20` | Tag 组件，P0-P3 |
| 套件 | `w-24` | 所属套件名称，`text-sm text-gray-500` |
| 状态 | `w-24` | 已关联/待添加标签 |

**用例行设计**：

| 状态 | 行样式 | 说明 |
|------|--------|------|
| 未关联 | `hover:bg-gray-50`，checkbox 可勾选 | 正常可选状态 |
| 已关联 | `opacity-50`，checkbox `disabled checked` | 灰显+禁用勾选，右侧显示 ✓ 已添加 标签 |

**已关联行详细规格**：

| 元素 | 样式 |
|------|------|
| 行 | `opacity-50 cursor-default` |
| Checkbox | `disabled checked w-4 h-4 rounded border-gray-300 text-indigo-600` |
| 编号 | `text-sm text-gray-400` |
| 标题 | `text-sm text-gray-500`（降低对比度） |
| 优先级 Tag | 正常 Tag 样式，但整体行降低透明度 |
| 状态标签 | `Tag.jsx` 显示 "已添加"，使用 `bg-indigo-100 text-indigo-700` |

**未关联行详细规格**：

| 元素 | 样式 |
|------|------|
| 行 | `hover:bg-gray-50 transition-colors` |
| Checkbox | `w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500` |
| 编号 | `text-sm text-gray-400` |
| 标题 | `text-sm text-gray-900 font-medium` |
| 优先级 | Tag 组件 |
| 套件 | `text-sm text-gray-500` |
| 状态 | 空或显示 "待添加" `text-xs text-gray-400` |

**分页**：

复用现有 `Pagination.jsx`，位于列表底部。
- 每页 20 条
- `Pagination` 组件参数: `current`, `total`, `totalItems`, `onChange`

### 3.4 底部操作区

**布局**：弹窗 footer 区域，`border-t border-gray-200` 分隔。

```
┌── 底部操作区 ──────────────────────────────────────────────┐
│                                                             │
│  左侧信息:                                                  │
│    已选择 2 条用例（其中 1 条已添加，将跳过）                 │
│    text-sm text-gray-600                                     │
│    选中数 text-indigo-600 font-medium                        │
│                                                             │
│  执行人选择:                                                │
│    执行人: [未分配 ▾]                                       │
│    select-field w-28                                         │
│    选项: 未分配 / 张三(admin) / 李四(member) / 王五(member) │
│                                                             │
│  右侧按钮:                                                  │
│    [取消]  btn-secondary                                     │
│    [确认添加]  btn-primary                                   │
│    disabled when selectedCount === 0                        │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

**底部操作区规格**：

| 元素 | 样式 | 说明 |
|------|------|------|
| 已选信息 | `text-sm text-gray-600` | "已选择 **N** 条用例"，N 用 `text-indigo-600 font-medium` |
| 跳过提示 | `text-xs text-gray-400` | "(其中 M 条已添加，将跳过)"，仅 M>0 时显示 |
| 执行人标签 | `text-sm font-medium text-gray-700` | "执行人" |
| 执行人下拉 | `.select-field w-28` | 默认"未分配"，选项为项目成员 |
| 取消按钮 | `btn-secondary` | 关闭弹窗 |
| 确认按钮 | `btn-primary` | 提交，`disabled` 当 `newSelectedCount === 0` |
| 确认按钮-加载态 | `btn-primary disabled` | 文字变为 "添加中..." |

**底部操作区布局**：

```
flex items-center justify-between gap-4
  左: flex items-center gap-6 (信息 + 执行人)
  右: flex items-center gap-3 (按钮)
```

---

## 4. AddToIterationModal — 迭代选择弹窗（用例侧触发）

**弹窗规格**：

| 属性 | 值 |
|------|-----|
| 组件 | `Modal.jsx` |
| 尺寸 | `size="md"` (max-w-lg = 512px) |
| 标题 | "添加到迭代" |
| 底栏 | `[取消]` btn-secondary + `[确认]` btn-primary |

### 4.1 弹窗内部结构

```
┌── 添加到迭代 ──────────────────────────────────────────┐
│                                                          │
│  ┌── 进行中 ────────────────────────────────────────┐    │
│  │  ● Sprint 12  v1.2.0  8条用例  06-01 ~ 06-14    │    │
│  │    bg-blue-50 hover:bg-blue-100 rounded-lg p-3   │    │
│  │    cursor-pointer 选中:border-indigo-300          │    │
│  │                                                    │    │
│  │  ● Sprint 11  v1.1.0  5条用例  05-15 ~ 05-28    │    │
│  │                                                    │    │
│  └────────────────────────────────────────────────────┘    │
│                                                          │
│  ┌── 未开始 ────────────────────────────────────────┐    │
│  │  ● Sprint 13  v1.3.0  0条用例  07-01 ~ 07-14    │    │
│  │    bg-gray-50 hover:bg-gray-100 rounded-lg p-3   │    │
│  │                                                    │    │
│  └────────────────────────────────────────────────────┘    │
│                                                          │
│  ┌── 已完成 ────────────────────────────────────────┐    │
│  │  ● Sprint 10  v1.0.0  12条用例  04-01 ~ 04-14   │    │
│  │    bg-emerald-50 hover:bg-emerald-100 p-3        │    │
│  │                                                    │    │
│  └────────────────────────────────────────────────────┘    │
│                                                          │
│                    [取消]  [确认]                         │
└──────────────────────────────────────────────────────────┘
```

### 4.2 分组标题设计

| 状态 | 标题样式 | 列表容器样式 |
|------|---------|-------------|
| 进行中 | `text-xs font-medium text-blue-600 uppercase tracking-wide` + `●` 蓝色圆点 | `bg-blue-50 rounded-lg` |
| 未开始 | `text-xs font-medium text-gray-600 uppercase tracking-wide` + `●` 灰色圆点 | `bg-gray-50 rounded-lg` |
| 已完成 | `text-xs font-medium text-emerald-600 uppercase tracking-wide` + `●` 绿色圆点 | `bg-emerald-50 rounded-lg` |

分组标题间距：`mb-2 mt-4`（首个分组 `mt-0`）。

### 4.3 迭代行设计

| 元素 | 样式 | 说明 |
|------|------|------|
| 行容器 | `flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors` | 可点击 |
| 默认态 | 分组对应背景色 + `hover:bg-{color}-100` | 悬停加深 |
| 选中态 | `border-2 border-indigo-300 bg-white` + 左侧 `ring-2 ring-indigo-500` | 明确选中 |
| 迭代名 | `text-sm font-medium text-gray-900` | 主要信息 |
| 版本号 | `text-xs text-gray-500` | 次要信息 |
| 用例数 | `text-xs text-gray-400` | "X 条用例" |
| 日期范围 | `text-xs text-gray-400` | "06-01 ~ 06-14" |
| 空迭代 | 用例数显示 "0 条用例" | 可选（空迭代更适合关联） |

**选中态视觉**：

```
未选中：
  ┌─ bg-blue-50 rounded-lg p-3 ──────────────────┐
  │  Sprint 12  v1.2.0  8条  06-01~06-14         │
  └───────────────────────────────────────────────┘

选中后：
  ┌─ bg-white border-2 border-indigo-300 rounded-lg p-3 ──┐
  │  ✓ Sprint 12  v1.2.0  8条  06-01~06-14               │
  │     左侧 indigo ring-2                                │
  └────────────────────────────────────────────────────────┘
```

选中态新增 ✓ 标记：`text-indigo-600 font-medium`。

---

## 5. 用例管理页变更 — 批量操作入口

### 5.1 用例表格新增 checkbox 列

**变更点**：在 `TestCases.jsx` 表格左侧新增 checkbox 列。

```
现有：
  [#] | 标题 | 优先级 | 套件 | 标签 | 操作

新增后：
  [☐] | [#] | 标题 | 优先级 | 套件 | 标签 | 操作
```

**Checkbox 列规格**（与执行页面一致）：

| 属性 | 值 |
|------|-----|
| 宽度 | `w-12` |
| 表头 | 全选 checkbox |
| 每行 | 单行 checkbox |
| 选中态 | `text-indigo-600` |

### 5.2 批量操作栏

**触发条件**：勾选 ≥1 条用例后，表格上方浮现批量操作栏。

```
┌── 批量操作栏 ────────────────────────────────────────────────┐
│  已选 3 条  |  [添加到迭代]  |  [取消选择]                    │
│  bg-indigo-50 border border-indigo-200 rounded-lg p-3        │
└───────────────────────────────────────────────────────────────┘
```

**批量操作栏规格**：

| 元素 | 样式 | 说明 |
|------|------|------|
| 计数 | `text-sm font-medium text-indigo-700` | "已选 N 条" |
| 添加到迭代 | `btn-secondary btn-sm inline-flex items-center gap-1.5` | 图标: link SVG (w-4 h-4) + 文字 "添加到迭代" |
| 取消选择 | `text-sm text-gray-500 hover:text-gray-700` | 清空勾选 |
| 容器 | `bg-indigo-50 border border-indigo-200 rounded-lg p-3 mb-4` | 位于筛选区和表格之间 |

**添加到迭代按钮 SVG 图标**：
```svg
<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" 
        d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/>
</svg>
```

---

## 6. 交互状态设计

### 6.1 关联弹窗状态流转

| 状态 | 说明 | 视觉反馈 |
|------|------|---------|
| 初始加载 | 打开弹窗，加载套件树+用例列表 | 套件树和列表区各自显示 `loading` spinner |
| 浏览选择 | 点击树节点切换右侧列表 | 树节点高亮，右侧列表刷新 |
| 勾选用例 | checkbox 勾选/取消 | 底部计数实时更新 |
| 勾选套件 | 勾选树节点 checkbox | 递归选中所有子用例，右侧列表全选 |
| 已关联灰显 | 已关联用例行 opacity-50 | checkbox disabled，状态显示"已添加" |
| 确认添加 | 点击确认按钮 | 按钮→"添加中..." disabled |
| 添加成功 | 后端返回 added/skipped | 弹窗关闭 + Toast "已添加 N 条用例（跳过 M 条重复）" |
| 添加失败 | 后端报错 | Toast 报错 + 弹窗不关闭 |

### 6.2 移除用例状态流转

| 状态 | 说明 | 视觉反馈 |
|------|------|---------|
| 点击移除 | 点击行操作「移除」按钮 | 弹出确认弹窗 |
| 确认移除 | 确认弹窗点击「确认移除」 | 按钮→"移除中..."，行变为 `opacity-30` |
| 移除成功 | API 返回成功 | 列表刷新 + 统计更新 + Toast "已移除" |
| 移除失败 | API 报错 | Toast 报错，行恢复 |

### 6.3 用例侧「添加到迭代」流转

| 状态 | 说明 | 视觉反馈 |
|------|------|---------|
| 勾选用例 | 勾选 checkbox | 批量操作栏浮现，计数更新 |
| 点击添加 | 点击「添加到迭代」 | 弹出迭代选择弹窗 |
| 选择迭代 | 点击迭代行 | 行选中态（border + ring） |
| 确认 | 点击「确认」 | 按钮→"添加中..." |
| 成功 | — | Toast "已添加 N 条用例到 {迭代名}"，checkbox 清空 |
| 失败 | — | Toast 报错 |

### 6.4 经办人内联编辑流转（P1）

| 状态 | 说明 | 视觉反馈 |
|------|------|---------|
| 默认 | 显示经办人姓名 | `text-sm text-gray-600`，hover 时 `bg-gray-50` |
| 点击 | 点击经办人单元格 | 变为 `<select>` 下拉 |
| 选择 | 选择新经办人 | 下拉消失，显示新经办人名称旁 spinner |
| 保存成功 | API 返回成功 | spinner 消失，名称更新 |
| 保存失败 | API 报错 | spinner 消失，恢复旧经办人名称 + Toast |

---

## 7. 空状态设计

### 7.1 关联弹窗空状态

| 场景 | 显示 | 样式 |
|------|------|------|
| 无套件 | 树区域: "暂无套件，请先创建套件" | `text-sm text-gray-400 text-center py-8` |
| 套件下无用例 | 右侧: "该套件下暂无用例" | `text-sm text-gray-400 text-center py-8` |
| 全部已关联 | 右侧: "所有用例已关联到此迭代" + 绿色 ✓ icon | `text-sm text-emerald-600 text-center py-8` |

### 7.2 迭代选择弹窗空状态

| 场景 | 显示 | 样式 |
|------|------|------|
| 无迭代 | "暂无迭代，请先创建迭代" | `text-sm text-gray-400 text-center py-8` |

### 7.3 执行页空迭代

| 场景 | 显示 | 样式 |
|------|------|------|
| 迭代无用例 | 统计栏全部为 0 + 表格: "此迭代暂无关联用例，点击「+ 关联用例」添加" | `text-sm text-gray-400 text-center py-12` + 蓝色链接文字 |

---

## 8. 响应式适配

| 断点 | 关联弹窗调整 | 迭代选择弹窗调整 | 执行页调整 |
|------|-------------|-----------------|-----------|
| ≥1024px | `xl` 弹窗 (896px)，左右分栏正常 | `md` 弹窗 (512px) | 表格全列显示 |
| 768-1023px | `lg` 弹窗 (672px)，左右分栏变上下（树30%高 + 列表70%高，竖向堆叠） | `md` 弹窗不变 | 部分列隐藏（备注列隐藏） |
| <768px | `full` 弹窗 (full width + padding)，纯竖向堆叠 | `sm` 弹窗 (448px) | 表格精简，操作按钮折叠 |

---

## 9. 动效设计

| 场景 | 动效 | 参数 |
|------|------|------|
| 勾选用例 | checkbox 缩放反馈 | `scale(1.1)` → `scale(1)`, 150ms |
| 批量操作栏浮现 | 从上方滑入 | `translateY(-8px) opacity(0)` → `translateY(0) opacity(1)`, 200ms ease |
| 已关联标记 | 静态显示 | 无动效（避免视觉干扰） |
| 移除行消失 | 行淡出收缩 | `opacity(1) height(auto)` → `opacity(0) height(0)`, 300ms ease |
| 经办人切换 | 文字淡入淡出 | `opacity(0)` → `opacity(1)`, 200ms |
| 选中迭代行 | border/ring 出现 | `border-width: 0` → `2px`, `ring-size: 0` → `2px`, 200ms ease |

---

## 10. 无障碍设计

| 要求 | 实现 |
|------|------|
| 键盘导航 | Tab 顺序：树节点 → 用例 checkbox → 搜索 → 分页 → 执行人下拉 → 取消 → 确认 |
| Focus 可见 | 所有交互元素 `focus:ring-2 focus:ring-indigo-500` |
| Screen reader | 弹窗 `role="dialog"` + `aria-label="关联用例到{迭代名}"`；checkbox `aria-label="{用例标题} {编号}"` |
| 状态通知 | 关联成功/移除通过 Toast + `aria-live="polite"` |
| 色彩对比 | 所有文字/背景对比度 ≥ 4.5:1 (WCAG AA) |
| 移除确认 | 确认弹窗 `role="alertdialog"` + `aria-describedby` |

---

## 11. 组件架构图

```
Execution.jsx (修改)
├── [+ 关联用例] button → showAddCasesModal state
├── checkbox column (新增)
├── batch action bar (新增)
│   ├── assign dropdown
│   └── [批量移除] → removeConfirmModal
├── 移除 button (每行新增) → removeConfirmModal
├── 经办人 inline-edit (P1)
│
├── AddCasesModal.jsx (新增)
│   ├── SuiteTree (复用+增强: 勾选+计数)
│   ├── 用例列表 (checkbox + 已关联灰显)
│   ├── Pagination (复用)
│   └── footer: 执行人下拉 + 确认添加
│
└── RemoveConfirmModal (内联于 Execution)
    └── Modal size="sm" + 确认文案 + [确认移除]

TestCases.jsx (修改)
├── checkbox column (新增)
├── batch action bar (新增)
│   └── [添加到迭代] → showAddToIterationModal state
│
└── AddToIterationModal.jsx (新增)
    ├── 迭代分组列表 (进行中/未开始/已完成)
    ├── 选中态管理
    └── footer: [确认]

api.js (修改)
├── iterationAPI.updateCaseAssignee (新增)
├── iterationAPI.batchAssign (新增)
├── iterationAPI.batchRemove (新增)
└── iterationAPI.listCases (调整: exclude_iteration param)
```

---

> **文档结束** — 本 UI 规范与 Feature-Spec-Iteration-CaseLink.md 功能规格配套，开发阶段参照实施。
