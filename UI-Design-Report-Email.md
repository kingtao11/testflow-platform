# 测试报告邮件发送 — UI 设计规范

> **设计日期**：2026-06-18  
> **设计师**：UI Designer  
> **所属功能**：Report Email Delivery  
> **设计基准**：TestFlow 现有 Tailwind + 自定义组件体系

---

## 1. 设计系统继承

本功能严格继承现有平台设计语言，不引入新 Token 或新组件类。

| 继承项 | 现有规范 | 本功能使用方式 |
|--------|---------|---------------|
| 主色调 | Indigo-600 (`btn-primary`) | 发送按钮、选中态 |
| 卡片 | `.card` + `p-6` + `rounded-xl` | 邮件预览面板外框 |
| 弹窗 | `Modal.jsx` (size: sm/md/lg/xl) | 发送邮件弹窗用 `size="xl"` |
| 输入框 | `.input-field` / `.select-field` | 主题、附言、邮箱输入 |
| 按钮 | `.btn-primary` / `.btn-secondary` / `.btn-sm` | 发送、取消、编辑 |
| Toast | `useToast()` 全局提示 | 发送成功/失败反馈 |
| 字号层级 | h1=20px / h2=18px / body=14px | 遵循现有层级 |
| 间距节奏 | `space-y-6` / `gap-4` / `p-6` | 遵循现有间距 |

**新增颜色 Token（仅邮件模板内使用，不影响平台 UI）**：

| Token | 用途 | 值 |
|-------|------|-----|
| `--email-passed` | 用例通过 | `#10B981` (emerald-500) |
| `--email-failed` | 用例失败 | `#EF4444` (red-500) |
| `--email-blocked` | 用例阻塞 | `#F59E0B` (amber-500) |
| `--email-skipped` | 用例跳过 | `#3B82F6` (blue-500) |
| `--email-not-executed` | 用例未执行 | `#9CA3AF` (gray-400) |
| `--email-fatal` | Bug 致命 | `#DC2626` (red-600) |
| `--email-severe` | Bug 严重 | `#EA580C` (orange-600) |
| `--email-normal` | Bug 一般 | `#D97706` (amber-600) |
| `--email-tip` | Bug 提示 | `#6B7280` (gray-500) |

---

## 2. 页面级 UI 设计

### 2.1 报告详情页 — 新增"发送邮件"按钮

**位置**：结论区块标题行右侧，与"编辑"按钮并列。

**变更点**：在 `Reports.jsx` 的 Conclusion card header `flex` 行中，在"编辑"按钮后面追加一个"发送邮件"按钮。

```
现有：
  [测试结论]  ───────────────  [编辑]

新增后：
  [测试结论]  ──────  [发送邮件]  [编辑]
```

**按钮规格**：

| 属性 | 值 |
|------|-----|
| 类名 | `btn-secondary btn-sm` + `inline-flex items-center gap-1.5` |
| 图标 | SVG mail icon (18×18, stroke, indigo-500) |
| 文字 | "发送邮件" |
| 禁用态 | `report === null` 时 `disabled` + `title="请先选择并生成报告"` |
| 激活态 | 有报告数据时正常可点击 |

**按钮 SVG 图标**：
```svg
<svg class="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" 
        d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
</svg>
```

---

### 2.2 发送邮件弹窗 (SendEmailModal)

**弹窗规格**：

| 属性 | 值 |
|------|-----|
| 组件 | `Modal` (复用现有) |
| 尺寸 | `size="xl"` (max-w-4xl = 896px) |
| 标题 | "发送测试报告邮件" |
| 内部滚动 | Modal 已有 `overflow-y-auto` |
| 底栏 | `[取消]` btn-secondary + `[发送]` btn-primary |

**弹窗内部结构 — 四大区块（竖向排列，间距 `space-y-5`）**：

#### 区块 1：邮件主题

```
┌─ 邮件主题 ─────────────────────────────────────┐
│  label: "邮件主题"  text-sm font-medium gray-700 │
│  input: .input-field  value 默认自动生成          │
│  placeholder: "[迭代测试报告] {迭代名} - {版本}"  │
└─────────────────────────────────────────────────┘
```

- 默认值由前端根据 `report.iteration.name` + `report.iteration.version` 自动拼接
- 用户可手动修改
- 无额外校验（空值时弹 Toast 提示"请输入邮件主题"）

#### 区块 2：收件人选择

这是最复杂的区块，分为"项目成员"和"外部邮箱"两个子区域。

**项目成员列表**：

```
┌─ 收件人 ──────────────────────────────────────────────┐
│  label: "收件人"  text-sm font-medium gray-700          │
│                                                         │
│  ┌── 项目成员 ──────────────────────────────────────┐   │
│  │  小标题: "项目成员" text-xs gray-500 uppercase   │   │
│  │                                                    │   │
│  │  ☑ 张三  zhangsan@testflow.com  [admin]           │   │
│  │  ☑ 李四  lisi@testflow.com      [member]          │   │
│  │  ☐ 王五  wangwu@testflow.com    [member]          │   │
│  │  ☐ 赵六  (未设置邮箱)            [member] ✕灰显   │   │
│  │                                                    │   │
│  │  ┌─ 全选 ────────────────────────────────┐        │   │
│  │  │ [全选有邮箱成员] btn-xs btn-secondary  │        │   │
│  │  └──────────────────────────────────────┘        │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
│  ┌── 外部邮箱 ─────────────────────────────────────┐   │
│  │  小标题: "外部邮箱" text-xs gray-500 uppercase   │   │
│  │                                                    │   │
│  │  ┌─ 已添加邮箱 ─────────────────────────────┐    │   │
│  │  │ pm@partner.com                    [✕ 删除] │    │   │
│  │  │ dev@outsourcing.com               [✕ 删除] │    │   │
│  │  └──────────────────────────────────────────┘    │   │
│  │                                                    │   │
│  │  ┌─ 添加新邮箱 ─────────────────────────────┐    │   │
│  │  │ [输入邮箱...]   [+ 添加] btn-xs          │    │   │
│  │  └──────────────────────────────────────────┘    │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
│  选中提示: "已选择 3 位收件人" text-sm indigo-600        │
└─────────────────────────────────────────────────────────┘
```

**成员行设计规格**：

| 元素 | 样式 | 说明 |
|------|------|------|
| Checkbox | `w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500` | 标准 Tailwind checkbox |
| 姓名 | `text-sm font-medium text-gray-900` | 左对齐 |
| 邮箱 | `text-sm text-gray-500` | 姓名后面括号内 |
| 角色 badge | `text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-600` | 紧跟邮箱后 |
| 无邮箱行 | 整行 `opacity-40 cursor-not-allowed` | Checkbox disabled，邮箱显示"未设置邮箱" |

**外部邮箱行设计规格**：

| 元素 | 样式 | 说明 |
|------|------|------|
| 邮箱文本 | `text-sm text-gray-700` | 左对齐 |
| 删除按钮 | `text-xs text-red-500 hover:text-red-700 ml-auto` | 右对齐，✕ 图标或文字 |
| 添加输入 | `.input-field` + `flex-1` | 与添加按钮横排 |
| 添加按钮 | `btn-secondary btn-xs whitespace-nowrap` | "+" + "添加" |
| 重复邮箱 | 约校验后 Toast 提示 | 不允许添加已存在于项目成员或已添加列表中的邮箱 |

**智能默认勾选规则**：
- `role === 'admin'` 的成员默认勾选
- 其他成员默认不勾选

#### 区块 3：附言（可选）

```
┌─ 附言（可选） ─────────────────────────────┐
│  label: "附言（可选）"  text-sm font-medium │
│  textarea: .input-field  rows=3             │
│  placeholder: "添加附言，如注意事项..."      │
└─────────────────────────────────────────────┘
```

- 简洁 3 行 textarea，不占太多空间
- 内容会出现在邮件"附言"区块中

#### 区块 4：邮件预览

预览区模拟邮件客户端的渲染效果，在弹窗内提供一个可滚动的缩略预览。

```
┌─ 邮件预览 ────────────────────────────────────────────┐
│  小标题: "邮件预览" text-sm font-medium gray-700        │
│  切换: [简洁模式] [完整模式]  btn-xs 组合               │
│                                                         │
│  ┌── 预览容器 ──────────────────────────────────────┐   │
│  │  max-height: 320px  overflow-y: auto              │   │
│  │  background: #f9fafb  border: gray-200 rounded-lg │   │
│  │                                                    │   │
│  │  [邮件模板渲染内容 — 见第3节]                       │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
│  提示: "实际邮件效果可能因客户端不同略有差异" text-xs    │
└─────────────────────────────────────────────────────────┘
```

**预览模式切换**：
- **简洁模式**：只展示文字摘要（迭代信息 + 执行数据 + Bug数据 + 结论 + 附言）
- **完整模式**：展示含可视化图表的完整 HTML 邮件（进度条 + 色块柱状图）

---

## 3. 邮件 HTML 模板设计

邮件模板需兼容 Outlook / Gmail / QQ邮箱 / Foxmail，采用**内联 CSS + 文字优先**策略。

### 3.1 模板整体结构

```
宽度: 600px (邮件标准宽度)
背景: #ffffff
外边距: 0
内边距: 0
字体: 'Microsoft YaHei', 'PingFang SC', 'Helvetica Neue', Arial, sans-serif
字号: 14px (正文) / 16px (小标题) / 20px (大标题)
行高: 1.6
色调: 灰色系文字 + Indigo 强调色 + 语义色块
```

### 3.2 邜件各区块设计

#### Header 区

```html
<!-- 深色背景条 -->
<table width="600" bgcolor="#4F46E5" cellpadding="0" cellspacing="0">
  <tr>
    <td style="padding:24px 32px; color:#ffffff; font-size:20px; font-weight:600;">
      迭代测试报告
    </td>
  </tr>
  <tr>
    <td style="padding:0 32px 16px; color:#E0E7FF; font-size:14px;">
      Sprint 12 · v1.2.0 · 2026-06-01 ~ 2026-06-14
    </td>
  </tr>
</table>
```

视觉效果：Indigo-600 深色背景条，白色大标题，浅色副信息行。

#### 用例执行统计区

```html
<!-- 白底卡片 -->
<table width="600" bgcolor="#ffffff" cellpadding="0" cellspacing="0" 
       style="border:1px solid #E5E7EB; border-radius:8px;">
  <tr>
    <td style="padding:20px 32px; font-size:16px; font-weight:500; color:#111827;">
      用例执行统计
    </td>
  </tr>
  <!-- 数据行 -->
  <tr>
    <td style="padding:8px 32px;">
      <table width="536" cellpadding="0" cellspacing="0">
        <tr>
          <!-- 5列等宽，每列居中 -->
          <td width="107" align="center" style="...">
            <div style="font-size:24px; font-weight:700; color:#10B981;">4</div>
            <div style="font-size:12px; color:#6B7280;">通过</div>
          </td>
          <!-- 同理: 失败(red)、阻塞(amber)、跳过(blue)、未执行(gray) -->
        </tr>
      </table>
    </td>
  </tr>
  <!-- 进度条 -->
  <tr>
    <td style="padding:12px 32px 20px;">
      <!-- CSS 进度条：通过=绿/失败=红/其他=灰，总宽 536px -->
      <div style="background:#E5E7EB; border-radius:6px; height:8px; overflow:hidden;">
        <div style="float:left; width:50%; height:8px; background:#10B981;"></div>
        <div style="float:left; width:12.5%; height:8px; background:#EF4444;"></div>
        <div style="float:left; width:87.5%; height:8px; background:#9CA3AF;"></div>
      </div>
      <div style="font-size:14px; color:#374151; margin-top:8px;">
        通过率：66.7%
      </div>
    </td>
  </tr>
</table>
```

**进度条设计**：使用 `float:left` 布局（Outlook 不支持 flex），8px 高度圆角条，各段按比例着色。

#### Bug 统计区

```html
<table width="600" bgcolor="#ffffff" cellpadding="0" cellspacing="0"
       style="border:1px solid #E5E7EB; border-radius:8px;">
  <tr>
    <td style="padding:20px 32px; font-size:16px; font-weight:500; color:#111827;">
      缺陷统计
    </td>
  </tr>
  <!-- 色块柱状图 -->
  <tr>
    <td style="padding:12px 32px;">
      <table width="536" cellpadding="0" cellspacing="4">
        <tr>
          <!-- 致命 -->
          <td width="134" valign="bottom" align="center">
            <div style="background:#DC2626; width:60px; height:40px; border-radius:4px 4px 0 0;
                        display:inline-block; text-align:center; line-height:40px; color:#fff; font-size:14px; font-weight:600;">
              1
            </div>
            <div style="font-size:11px; color:#6B7280; margin-top:4px;">致命</div>
          </td>
          <!-- 严重/一般/提示同理，高度按数值比例缩放 -->
        </tr>
      </table>
      <div style="font-size:13px; color:#6B7280; margin-top:8px;">
        Bug 总数：4 · 未关闭：3
      </div>
    </td>
  </tr>
</table>
```

**色块柱状图设计**：用固定宽度色块表示每个严重等级，高度按数值比例缩放（最大值=60px），`border-radius:4px 4px 0 0` 顶部圆角，文字居中。

#### 结论 + 附言区

```html
<table width="600" bgcolor="#F9FAFB" cellpadding="0" cellspacing="0"
       style="border:1px solid #E5E7EB; border-radius:8px;">
  <tr>
    <td style="padding:20px 32px; font-size:14px; color:#374151; line-height:1.6;">
      <!-- 测试结论 -->
      <div style="font-size:16px; font-weight:500; color:#111827; margin-bottom:8px;">测试结论</div>
      <div style="white-space:pre-wrap;">报告结论内容...</div>
      
      <!-- 附言（如果有） -->
      <div style="border-top:1px solid #E5E7EB; margin-top:16px; padding-top:16px;">
        <div style="font-size:13px; font-weight:500; color:#6B7280;">附言</div>
        <div style="font-size:14px; color:#374151; margin-top:4px;">自定义附言内容...</div>
      </div>
    </td>
  </tr>
</table>
```

#### Footer 区

```html
<table width="600" bgcolor="#F9FAFB" cellpadding="0" cellspacing="0">
  <tr>
    <td style="padding:16px 32px; font-size:12px; color:#9CA3AF; text-align:center;">
      此邮件由 TestFlow 测试管理平台自动发送 · 
      <a href="{reportLink}" style="color:#4F46E5;">查看完整报告</a>
    </td>
  </tr>
</table>
```

---

## 4. SMTP 配置区块设计

**位置**：新增 `SmtpConfig.jsx` 页面，路由 `/smtp-config`，侧边栏新增"邮件配置"入口。  
**风格**：与 `AIConfig.jsx` 保持完全一致（卡片 + 表单 + 预置模板 + 测试按钮）。

### 区块结构

```
┌─ SMTP 邮件配置 ──────────────────────────────────┐
│  h1: "邮件配置"  text-xl font-semibold             │
│                                                    │
│  ┌── 预置模板选择 ────────────────────────────┐    │
│  │  label: "邮箱提供商"                         │    │
│  │  select: .select-field                       │    │
│  │  options: QQ邮箱 / 163邮箱 / Gmail / 自定义  │    │
│  │                                              │    │
│  │  提示: "QQ邮箱需使用授权码而非登录密码"      │    │
│  │  text-xs amber-600 (仅 QQ 模板时显示)        │    │
│  └─────────────────────────────────────────────┘    │
│                                                    │
│  ┌── 服务器配置 ──────────────────────────────┐    │
│  │  grid cols-2:                                │    │
│  │    SMTP服务器  .input-field (自动填充)        │    │
│  │    端口       .input-field (自动填充)        │    │
│  │  SSL/TLS     checkbox (自动填充)             │    │
│  └─────────────────────────────────────────────┘    │
│                                                    │
│  ┌── 发件账号 ────────────────────────────────┐    │
│  │  发件邮箱    .input-field                    │    │
│  │  密码/授权码  .input-field type=password     │    │
│  │  发件人名称  .input-field                    │    │
│  │                                              │    │
│  │  [测试连接] btn-secondary                    │    │
│  │  结果: ✓ 连接成功 / ✗ 连接失败: {error}     │    │
│  └─────────────────────────────────────────────┘    │
│                                                    │
│  ┌── 注意事项 ────────────────────────────────┐    │
│  │  text-xs gray-500                            │    │
│  │  "QQ邮箱日发送上限约500封，163邮箱约200封"   │    │
│  │  "公共SMTP邮件可能被企业邮箱归为垃圾邮件"    │    │
│  └─────────────────────────────────────────────┘    │
│                                                    │
│  [重置]  [保存配置]                                │
└────────────────────────────────────────────────────┘
```

**预置模板自动填充规则**：

| 选择模板 | 自动填入 |
|----------|---------|
| QQ邮箱 | host=`smtp.qq.com`, port=`465`, secure=true |
| 163邮箱 | host=`smtp.163.com`, port=`465`, secure=true |
| Gmail | host=`smtp.gmail.com`, port=`465`, secure=true |
| 自定义 | 清空所有字段，手动填写 |

选择模板后仅 `host/port/secure` 锁定不可编辑（或灰显），`发件邮箱/密码/名称` 始终可编辑。

---

## 5. 发送记录面板

**位置**：报告详情页 Conclusion card 下方新增一个 `Email History` card。

```
┌─ 邮件发送记录 ──────────────────────────────────────┐
│  h2: "邮件发送记录"  text-lg font-semibold            │
│                                                       │
│  ┌── 记录列表 ──────────────────────────────────┐    │
│  │  表头: 发送人 | 收件人 | 主题 | 时间 | 状态    │    │
│  │                                                │    │
│  │  张三 | 3人 | [迭代测试报告] Sprint 12 |       │    │
│  │        06-18 09:30 | ✓ 已发送                  │    │
│  │                                                │    │
│  │  张三 | 2人 | [迭代测试报告] Sprint 12 |       │    │
│  │        06-17 14:20 | ✗ 发送失败: SMTP超时      │    │
│  └────────────────────────────────────────────────┘    │
│                                                       │
│  无记录时: "暂无发送记录" text-gray-400 居中           │
└───────────────────────────────────────────────────────┘
```

**记录行样式**：

| 列 | 样式 |
|-----|------|
| 发送人 | `text-sm font-medium text-gray-900` |
| 收件人数 | `text-sm text-gray-600` + "X人" |
| 主题 | `text-sm text-gray-700` |
| 时间 | `text-sm text-gray-500` |
| 状态-成功 | `text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700` "已发送" |
| 状态-失败 | `text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700` "发送失败" + tooltip 显示 error_message |

---

## 6. 交互状态设计

### 6.1 发送按钮状态流转

| 状态 | 按钮文字 | 按钮样式 | 说明 |
|------|---------|---------|------|
| 默认 | "发送" | `btn-primary` | 正常态 |
| 发送中 | "发送中..." | `btn-primary disabled` | `isPending` 时 |
| 成功 | — | — | 关闭弹窗 + Toast "邮件发送成功" |
| 失败 | "发送" | `btn-primary` | 不关闭弹窗 + Toast "发送失败: {error}" |

### 6.2 收件人选择状态

| 操作 | 反馈 |
|------|------|
| 勾选成员 | 底部计数更新 "已选择 X 位收件人" |
| 取消勾选 | 底部计数更新 |
| 全选 | 所有有邮箱成员勾选，无邮箱成员不动 |
| 添加外部邮箱 | 校验格式 → 添加到列表 → 底部计数更新 |
| 重复邮箱 | Toast "该邮箱已存在" |
| 无效格式 | 输入框 `border-red-300` + 下方 `text-xs text-red-500` "请输入有效邮箱" |
| 删除外部邮箱 | 从列表移除 → 底部计数更新 |

### 6.3 预览实时更新

- 修改主题 → 预览 Header 标题实时更新
- 修改附言 → 预览附言区实时更新
- 勾选/取消收件人 → 不影响预览内容（预览只展示报告数据）

---

## 7. 响应式适配

| 断点 | 弹窗调整 |
|------|---------|
| ≥1024px | `xl` 弹窗 (896px)，成员列表 grid 2列 |
| 768-1023px | `lg` 弹窗 (672px)，成员列表单列 |
| <768px | `full` 弹窗 (full width + padding)，所有区块单列，预览区高度缩小至 200px |

---

## 8. 无障碍设计

| 要求 | 实现 |
|------|------|
| 键盘导航 | Tab 顺序：主题 → 成员 checkbox → 外部邮箱输入 → 添加按钮 → 附言 → 预览 → 取消 → 发送 |
| Focus 可见 | 所有交互元素 `focus:ring-2 focus:ring-indigo-500` |
| Screen reader | 弹窗 `role="dialog"` + `aria-label="发送测试报告邮件"`；checkbox `aria-label="{name} {email}"` |
| 状态通知 | 发送成功/失败通过 Toast + `aria-live="polite"` 通知 |
| 色彩对比 | 所有文字/背景对比度 ≥ 4.5:1 (WCAG AA) |

---

> **文档结束** — 本 UI 规范与 Feature-Spec-Report-Email.md 功能规格配套，开发阶段参照实施。
