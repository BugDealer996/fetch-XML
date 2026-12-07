# FetchXML

**自动捕获网页行为并导出 XML 的浏览器插件 / Automatic browser activity capture & XML export extension**

![FetchXML blue wave logo](logo-1024.png)

---

## 中文说明

### 它做什么

FetchXML 是一个 Chrome/Edge MV3 浏览器扩展。启用后**无需任何手动点击**：

- 自动记录你在所有网页上的点击、输入、表单更改、提交和页面跳转；
- 自动捕获主流 AI 助手的对话消息，区分你与助手的角色，并流式更新正在生成的回复；
- 侧边栏实时刷新，每条行为即时出现；
- 所有数据只保存在本机浏览器存储中，可随时一键导出为格式规范的 XML；
- 界面语言根据系统语言自动切换：中文系统显示中文，其他语言显示英文；
- 敏感字段（密码、邮箱、手机号等）的值会被隐藏，保护隐私。

### 安装

1. 克隆或下载本仓库；
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），开启「开发者模式」；
3. 点击「加载已解压的扩展程序」，选择本仓库根目录（包含 `manifest.json` 的目录）；
4. 点击工具栏上的蓝色海浪图标打开侧边栏，即可开始自动捕获。

也可以直接下载 `dist/` 中的压缩包，解压后按上述方式加载。

不想安装也可以打开 [`demo.html`](demo.html) 查看在线演示：它会模拟实时事件流，并支持筛选、暂停和导出 XML。

### 支持的 AI 平台

专用适配器（识别精准）覆盖：ChatGPT、DeepSeek、Gemini、Claude、Microsoft Copilot、豆包、通义千问、Kimi、文心一言、Grok、Perplexity、智谱清言、讯飞星火。

其他 AI 网站由通用启发式适配器兜底：只要页面包含对话结构和输入框，即可自动识别消息与角色。XML 中每条对话的 `source` 字段会标明具体平台（如 `chatgpt`、`gemini`、`doubao`）。

### 使用

- **开关**：侧边栏右上角的开关可暂停/恢复自动捕获；
- **筛选**：全部 / 点击 / 输入 / 对话；再按「平台」下拉框筛选具体 AI 平台；
- **清空**：删除所有已捕获事件；
- **导出 XML**：下载包含全部事件的 `.xml` 文件。

导出的 XML 结构示例见 [`examples/sample-capture.xml`](examples/sample-capture.xml)。

### 项目结构

| 路径 | 说明 |
|---|---|
| `manifest.json` | MV3 扩展清单，声明全网站注入与侧边栏 |
| `content.js` | 自动捕获点击、输入、导航及多平台 AI 对话（含通用兜底） |
| `background.js` | 事件存储、流式更新、设置管理与历史标签页注入 |
| `sidepanel.html/.css/.js` | 简洁双语文界面、平台筛选与 XML 导出 |
| `demo.html` | 无需安装的浏览器演示页 |
| `favicon.svg`, `logo-1024.png`, `icons/` | 蓝色海浪 logo（SVG、高清 PNG 与扩展图标） |
| `examples/sample-capture.xml` | 导出格式示例 |
| `dist/` | 可加载的扩展压缩包 |

### 隐私

数据仅存储在浏览器的 `chrome.storage.local` 中，不上传任何服务器。捕获上限为最近 3000 条事件，超出后自动淘汰最旧的记录。

---

## English

### What it does

FetchXML is a Chrome/Edge Manifest V3 extension. Once installed, **no manual clicking is required**:

- Automatically records clicks, typing, form changes, submissions and navigation on every website;
- Captures AI assistant conversations across mainstream platforms, distinguishing user and assistant roles, with live updates for streaming replies;
- Updates the side panel in real time — every action appears instantly;
- Stores everything locally and exports a well-formed XML file with one click;
- Switches UI language automatically: Chinese on Chinese systems, English otherwise;
- Masks sensitive field values (passwords, emails, phone numbers) for privacy.

To see it in action without installing anything, open [`demo.html`](demo.html) — it simulates a live event stream with filters, pause and XML export.

### Installation

1. Clone or download this repository;
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**;
3. Click **Load unpacked** and select the repository root (the folder containing `manifest.json`);
4. Click the blue wave toolbar icon to open the side panel. Capture starts automatically.

### Supported AI platforms

Dedicated adapters (precise recognition) cover ChatGPT, DeepSeek, Gemini, Claude, Microsoft Copilot, Doubao, Qwen, Kimi, ERNIE Bot, Grok, Perplexity, Zhipu GLM and Spark.

Other AI sites are handled by a heuristic fallback: any page with a conversation structure and an input box can be recognized automatically. Each message's `source` field in the XML identifies the platform (e.g. `chatgpt`, `gemini`, `doubao`).

### Usage

- **Switch** in the top-right corner pauses or resumes automatic capture;
- **Filters**: All / Clicks / Inputs / Chats; use the **Platform** dropdown to narrow down by AI platform;
- **Clear** removes all captured events;
- **Export XML** downloads all events as an `.xml` file.

See [`examples/sample-capture.xml`](examples/sample-capture.xml) for the export format.

### Privacy

All data stays in `chrome.storage.local` on your machine — nothing is uploaded. The buffer keeps the latest 3000 events.

---

Based on the SOE-CW2 coursework project. Logo: a simple blue wave.
