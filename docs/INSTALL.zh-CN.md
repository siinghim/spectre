# MARX 安装与使用手册

**2.6.0-preview.2 预览版** · [下载本版安装包](https://github.com/siinghim/spectre/releases/tag/v2.6.0-preview.2) · [English](https://github.com/siinghim/spectre/blob/v2.6.0-preview.2/docs/INSTALL.en.md)

想先试一课？手机安装 APK 后直接打开「第一课」。Windows 打开程序目录里的 `共读练习.html`，Ubuntu 运行 `marx --offline`。练习和书目导读无需账号。在线对话、圆桌需要模型服务，可能计费。

## 1　选择下载文件

在同一版本的 **Assets** 里按设备选一个。文件名前缀为 `MARX-2.6.0-preview.2-`。

| 设备 | 文件名结尾 | 首次运行 |
| --- | --- | --- |
| Windows 10/11 x64 | `win-x64-setup.exe` | 安装到当前账户，创建开始菜单入口 |
| Windows 便携版 | `win-x64.zip` | 全部解压后运行，和安装版功能相同 |
| Ubuntu 22.04 / 24.04 x86-64 | `ubuntu-amd64.deb` | 推荐。内置 Node.js 和 DSH，建议至少预留 2 GB |
| Ubuntu 轻量版 | `ubuntu-amd64-bootstrap.deb` | 离线练习随包提供，首次使用完整功能时下载依赖 |
| Android 8.0 及以上 | `android.apk` | 独立使用，无需电脑，建议先更新系统 WebView |

Ubuntu 两个包任选其一。安装时 apt 可能需要联网补齐系统依赖。GitHub 的 **Source code** 供开发者使用。各设备独立保存资料，无法自动同步。

**核对下载**　从同一版本下载 [SHA256SUMS.txt](https://github.com/siinghim/spectre/releases/download/v2.6.0-preview.2/SHA256SUMS.txt)。在下载目录运行下列命令之一，对照文件名和完整的 64 位十六进制值。不一致就停止安装，重新从项目发布页下载。校验值用于发现文件损坏，仍需确认发布来源。

Windows PowerShell

```powershell
Get-FileHash .\MARX-2.6.0-preview.2-win-x64-setup.exe -Algorithm SHA256
```

Ubuntu（只校验当前目录中已下载的文件）

```sh
sha256sum --ignore-missing -c SHA256SUMS.txt
```

也可在电脑上用同样的方法核对 APK 后再传到手机。

## 2　安装和退出

### Windows

1. 为程序预留约 1 GB 空间。双击安装包，检查目标路径，确认安装。当前预览版的 EXE 未做 Windows 发布者签名。若系统或单位策略拦截，先核实来源并联系管理员，保留系统防护设置。
2. 从开始菜单打开 **MARX 2.6.0-preview.2**。没有快捷方式时，在资源管理器地址栏输入 `%LOCALAPPDATA%\Programs\MARX\2.6.0-preview.2`，打开 `MARX.exe`。
3. 选便携版时，先把 ZIP 全部解压到短且可写的新路径。保留 DLL、`runtime`、`node_modules` 等相对位置。两种 Windows 包均内置 Node.js 和 DeepSeek Harness（DSH）。
4. 桌面窗口需要 .NET Framework 4.6.2 或更高版本和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。也可在程序目录双击 `开始共读.cmd` 使用浏览器。一次只开一个入口。退出桌面版请关闭窗口，浏览器版请回到终端按 **Ctrl+C**。

### Ubuntu

进入下载目录，打开终端。先确认第一条输出为 `amd64`，再安装。若下载了轻量版，将第二行的文件名换成 `MARX-2.6.0-preview.2-ubuntu-amd64-bootstrap.deb`。

```sh
dpkg --print-architecture
sudo apt install ./MARX-2.6.0-preview.2-ubuntu-amd64.deb
marx
```

- 也可从应用菜单打开 **MARX**。以普通用户启动。轻量版首次输入 `y`，从 nodejs.org 和 npm 下载并校验 Node.js、pnpm 和 DSH 依赖。按回车跳过下载并打开练习。稍后可用 `marx --install-runtime` 重试，完成后运行 `marx`。
- 浏览器将在本机随机端口打开。保留终端，退出时按 **Ctrl+C**。未自动打开浏览器时，在终端启动 `marx --no-open` 并打开本次显示的本机地址。请勿分享带登录信息的地址。
- 用 `marx --offline` 直接练习。查看文献库状态前，先退出正在运行的服务，然后执行 `marx --corpus status`。

### Android

1. 在安卓手机上下载 APK，用系统文件管理器打开。若系统询问，只为本次使用的来源允许安装，完成后可撤销该权限。设备受管理时请遵守管理员的安装限制。
2. 打开 **MARX**，点「中文」或 **English** 切换语言，用 **A− / A+** 调字号。第一课、34 条书目导读、64 个资源入口的目录和笔记可离线使用。点原文或网站会联网打开外部浏览器。
3. 要使用模型，进入「对话 → 配置模型」，填写自己账户可用的模型 ID 和 [DeepSeek API 密钥](https://platform.deepseek.com/)，点「使用」。手机直连 `api.deepseek.com`，不读取电脑账号。请勿将密钥填入聊天或笔记。
4. 普通对话随问题附带最近最多四轮交流。手机可用「学派圆桌」，不含桌面 DSH 的工具调用、会前检索、项目记忆和外置文献库。后台切换仍可能保留密钥，结束后点「清除密钥」，或按返回键直到确认退出。
5. 普通对话临时保留。有「会议记录」的版本会在手机上分场保存圆桌。旧版没有这个入口时，离开前请点「存入笔记」。点「笔记 → 导出 .txt」可保存笔记副本。导入 UTF-8 文本会追加到末尾，总计最多 10 万字符。

## 3　用一个问题开始

**先算一遍**　第一课假设日工资 200 元，每小时新创造价值 50 元。工作 8 小时，新价值 400 元，剩余价值 200 元，剩余价值率 100%。把工作日调到 10 小时，保持其他条件不变，看看结果是否变成 150%。

**再查原文**　电脑打开「书目与数据 → 精选书目」，手机打开「查文献」。搜“工作日”，打开原页核对上下文。点「带去精读」会填入草稿，仍可编辑。英文导读与中文导读链接到同一中文版本。

**让模型解释**　电脑首次启动按 DSH 提示登录可用账号，或在「模型设置」中选择 DeepSeek API，填写自己的 [API 密钥](https://platform.deepseek.com/)，将支持工具调用的模型设为默认模型。点「新会话」，确认预设为 **MARX**。手机按上面的步骤配置。试着发送下面的问题。

> 一位骑手的每单报酬从 6 元降到 5 元，平均每小时从 3 单增至 4 单。时薪提高了吗？如果还有每天两小时的无薪等待，判断还需要哪些信息？

**对照不同解释**　电脑点「多智能体圆桌」，手机点「对话 → 学派圆桌」。从 14 个学派中选 2 至 5 席。先选两席一轮，观察两方分别要求什么证据。调用次数预计为席位数 × 轮数 + 主持人 1 次，三席两轮共 7 次。停止后已发出的请求仍可能计费。

**继续讨论**　有「会议记录」的版本可重开已保存的圆桌，选填追问并点「追加一轮」，每次追加预计调用席位数加 1 次。要换议题请点「新建圆桌」。备份时电脑点「导出纪要」，手机点「存入笔记」后导出。旧版若没有会议记录，请在关窗或切换议题前备份。

**会前检索**　电脑端若有「立即检索」按钮，可在填写议题前预览结果。「网页 · DSH」可能另行计费。「论文 · OpenAlex」免密钥，只查学术文献。两者都只把公开关键词交给所选搜索服务。

**核查结果**　先自己算一次。骑手每小时的送单收入从 18 元升到 20 元。要算含等待时间的平均时薪，还需知道每天送单的小时数，以及等待时间是否已计入。桌面「资源总览 → 研究工具」可以试算投入产出、检验论证。「书目与数据 → 数据分析」可查询指标、查看来源、导出 CSV。多席共用同一个模型，结论可能有误，请核实原文和数字。更多操作见[桌面使用指南](https://github.com/siinghim/spectre/blob/v2.6.0-preview.2/docs/使用指南.md)。

## 4　隐私、升级与故障排查

模型服务商会收到主动发送的问题、相关对话和讨论材料，桌面端还可能发送所选记忆和工具结果。联网查询会向相应服务发送检索参数。仅分享原始安装包。不要分享使用后的程序目录、配置文件或私人备份。

| 平台 | 备份、升级与卸载 |
| --- | --- |
| Windows | 退出后备份程序目录内的 `.local-data`、存在的 `.corpus` 和 `corpus.local.json`。外置库另行备份。新版使用独立目录，首次启动前按需复制自己的资料。确认新版本可用后，删除不再使用的旧目录和 `shell:programs` 下对应快捷方式。 |
| Ubuntu | 默认数据在 `~/.local/share/marx/`，设置绝对路径 `XDG_DATA_HOME` 时为其下的 `marx/`。退出后备份 `.local-data` 与 `.corpus`。用相同的 apt 命令安装新版。`sudo apt remove gongdu-marx` 保留用户数据和轻量版下载的运行时。 |
| Android | 升级前备份圆桌记录并导出笔记。用相同签名的新版 APK 覆盖安装。卸载或清除应用数据会删除手机内的笔记和圆桌记录。签名不一致时先核实来源，不要贸然卸载。 |

- **Windows 提示目录已存在**　安装程序不会合并同版目录。先检查已有的 `MARX.exe` 能否启动。确需重装时请先退出、备份并移走原目录。
- **手机白屏或按钮不可用**　更新 Android System WebView 和 Chrome，完全退出后重开。
- **模型没有响应**　先检查联网、密钥、模型 ID、可用额度。桌面确认默认模型已配置。网页服务打不开时先检查终端是否仍在运行。
- **轻量版下载失败**　确认能访问 nodejs.org 与 registry.npmjs.org，再运行 `marx --install-runtime`。如有校验失败，请保留错误信息，勿跳过校验。
- **提交问题**　到 [Issues](https://github.com/siinghim/spectre/issues) 说明系统版本、包名、复现步骤和脱敏报错。请删去密钥、本机登录地址和私人对话。
