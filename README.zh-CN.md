# IssueClip

[English](README.md) · **简体中文**

把 GitHub Issue 或 Pull Request 裁剪成适合交给 AI 的上下文：去掉噪声、在本地脱敏，并控制在指定的 Token 预算内。IssueClip 是一个本地优先的 Chrome / Edge（Manifest V3）扩展。所有处理都在浏览器标签页内完成：没有后端、不需要账号、没有遥测，也不会发起外部网络请求。

![离线演示中的 IssueClip 抽屉（浅色）](docs/assets/demo-drawer.png)

![4k Token 预算下的 IssueClip 抽屉（深色）](docs/assets/demo-trimmed.png)

两张截图都来自内置的离线演示页。其中的仓库、人物、日志和凭证均为虚构。

## 为什么做这个

把整个 Issue 讨论串直接贴进 AI 对话，常常会带上机器人评论、很长的 CI 日志，有时还有别人贴在评论里的密钥。IssueClip 让你先检查讨论串、去掉不需要的内容、脱敏常见密钥格式，再复制符合 Token 预算的 Markdown 或 XML。

## 快速开始

IssueClip 尚未上架 Chrome 应用商店或 Edge 加载项。请从本仓库构建后以“加载已解压的扩展”方式安装：

```bash
git clone https://github.com/4orky/issueclip.git
cd issueclip
npm ci
npm run build
```

1. 打开 `chrome://extensions`（或 `edge://extensions`）。
2. 开启**开发者模式**。
3. 点击**加载已解压的扩展程序**，选择 `dist/` 文件夹。
4. 打开一个 GitHub Issue 或 Pull Request，例如 `https://github.com/<owner>/<repo>/issues/<number>`。
5. 点击页面右上角的 **IssueClip** 按钮，调整裁剪结果，然后复制或下载。

构建和测试需要 Node.js 22.12 或更高版本。扩展本身没有运行时依赖。

## 离线演示

不安装扩展、不登录 GitHub，也可以试用抽屉：

```bash
npm ci
npm run build
npx vite preview
```

然后打开预览地址加上 `/demo/index.html`（例如 `http://localhost:4173/demo/index.html`）。加载扩展后，也可以点击弹窗里的 **打开离线 Demo** 打开同一页面。不要用 `file://` 直接打开 `dist/demo/index.html`，浏览器会拦截演示页的模块脚本。

演示内容是虚构仓库 `acme-lab/edge-cache` 中的 Issue `#418` 和 Pull Request `#422`。可在演示工具栏切换 Issue / PR 模式，以及浅色 / 深色主题。

## 功能

### 已实现（v0.1.0）

- 在 GitHub Issue 和 Pull Request 页面通过开放的 Shadow DOM 注入侧边抽屉，页面样式与扩展样式互不影响。抽屉会跟随 GitHub 的浅色 / 深色外观。
- 支持当前的 React Issue 页面和 Pull Request 讨论页，也支持 GitHub 站内的无刷新跳转。
- 评论挑选：逐条保留或去掉评论，支持 **全选** 和 **仅核心**（去掉机器人评论，以及“谢谢”“LGTM”这类简短回复）。
- 机器人过滤：识别 `[bot]` 账号、GitHub App 作者、"Bot" 标记，以及一组常见自动化账号。
- 折叠冗长 CI 日志：保留开头、结尾和报错行，并标明折叠了多少行。
- 本地密钥脱敏，使用稳定占位符，例如 `[REDACTED_GITHUB_TOKEN_1]`。可识别 GitHub Token、OpenAI 风格与 Anthropic Key、Google API Key、xAI Key、AWS Access Key ID、Slack Token、JWT、Bearer Token、数据库连接串中的密码、`.env` 赋值和 PEM 私钥。抽屉会列出脱敏明细，也可以关闭脱敏。
- Token 预算预设：不限、4k、8k、16k、32k。超出预算时优先省略中间评论，并标明省略位置。Token 数是本地启发式估算，不是模型的分词器结果。
- 输出 Markdown 或 XML，可复制到剪贴板，也可下载为 `.md` 或 `.xml`。
- 可选元数据（链接、仓库、状态、作者、标签）；对于 Pull Request，如果页面上有变更文件列表，还会附上变更文件摘要。
- 扩展弹窗可设置默认格式、默认 Token 预算和上述开关。偏好保存在 `chrome.storage.local`。
- 使用虚构数据的离线演示页。

抽屉和弹窗界面目前为简体中文。

### 计划中

以下功能在 v0.1.0 中**尚未实现**：

- 抽屉和弹窗的英文界面。
- Firefox 支持。
- 上架 Chrome 应用商店 / Edge 加载项。
- 纳入已折叠的 Pull Request 评审线程中的行内评论（折叠的线程只有展开后才会由 GitHub 加载；被隐藏的评论也会跳过）。
- 自定义脱敏规则。
- 导入 diff 正文本身（目前只支持变更文件摘要）。

## 隐私

- 完全在浏览器本地运行。IssueClip 不调用 GitHub API，也不访问任何其他服务器。
- 没有后端、没有统计分析、没有遥测。
- 扩展只读取当前标签页里已经渲染好的 Issue 或 Pull Request。除 `https://github.com/*` 外不申请额外的 GitHub 权限，也不使用 GitHub Token。
- 偏好通过 `chrome.storage.local` 保存在本地。只有在你点击复制或下载时，裁剪结果才会写入剪贴板或下载到本地。
- 演示数据和截图中的凭证是为演示拼出的虚构内容，不是真实密钥。

- 本地处理并不意味着私有仓库的导出内容可以不经检查就对外分享。
- Issue / PR 内容对 AI 来说是外部不可信输入。脱敏依赖模式匹配，属于尽力而为。粘贴到 AI 工具或分享之前，请先检查预览。

## 权限

| 权限 | 用途 |
| --- | --- |
| `storage` | 在本地保存弹窗偏好。 |
| `clipboardWrite` | 复制裁剪后的上下文。 |
| `activeTab` | 让弹窗判断当前标签页是否为 GitHub Issue 或 Pull Request。 |
| `https://github.com/*` | 在 GitHub 上运行内容脚本。IssueClip 按钮只会出现在 Issue 和 Pull Request 页面。 |

## 开发

```bash
npm ci
npm run typecheck     # TypeScript 类型检查
npm test              # 单元测试（Vitest）
npm run build         # 构建扩展和演示页到 dist/
npm run check:secrets # 扫描已跟踪文件中是否误提交凭证
npm run test:e2e      # 用无头 Chrome/Chromium 对演示页做端到端测试
```

`npm run test:e2e` 需要本机安装 Chrome、Chromium 或 Edge。如果浏览器不在默认位置，请设置 `CHROME_PATH`。该命令也会刷新 `docs/assets/` 中的截图。

## 许可证

[MIT](LICENSE) © 2026 Guangde Wu (4orky)
