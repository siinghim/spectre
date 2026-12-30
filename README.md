# MARX · 读懂经济与社会

MARX 是一款政治经济学智能体。你可以直接提问，分析时事和社会现象，也可以查原著、做算例、组织共读。例如，外卖平台打价格战，消费者省下的钱由谁承担？用「时事」追问骑手、商家和平台各自的处境，用「圆桌」比较不同学派的解释，再找数据检验。

本仓库的 `master` 分支维护基于 DeepSeek Harness 的 MARX。原有 Spectre 版本及其历史保留在 [legacy 分支](https://github.com/siinghim/spectre/tree/legacy)。

[MIT + NO CLAUDE 许可](LICENSE) · [数据库与文献致谢](#数据库与文献致谢)

## 下载安装 · Download

**[下载 MARX 2.6.0-preview.2 · GitHub Release](https://github.com/siinghim/spectre/releases/tag/v2.6.0-preview.2)** · [中文安装与使用手册](docs/INSTALL.zh-CN.md) · [English installation and user guide](docs/INSTALL.en.md)

这是预览版。按设备下载一个包即可，无需克隆仓库。Windows 和 Ubuntu 提供完整的 DSH 共读体验。Android 可独立使用，三端各自保存资料。安装前可用 [SHA256SUMS.txt](https://github.com/siinghim/spectre/releases/download/v2.6.0-preview.2/SHA256SUMS.txt) 核对文件。

| 平台 Platform | 下载 Download | 打开方式 Get started |
| --- | --- | --- |
| Windows 10 / 11 x64 | [安装版 EXE](https://github.com/siinghim/spectre/releases/download/v2.6.0-preview.2/MARX-2.6.0-preview.2-win-x64-setup.exe) · [便携版 ZIP](https://github.com/siinghim/spectre/releases/download/v2.6.0-preview.2/MARX-2.6.0-preview.2-win-x64.zip) | 安装后从开始菜单打开，或完整解压便携版再运行 MARX.exe。进入共读后可切换为 English。 |
| Ubuntu amd64 | [完整版 DEB](https://github.com/siinghim/spectre/releases/download/v2.6.0-preview.2/MARX-2.6.0-preview.2-ubuntu-amd64.deb) · [轻量版 DEB](https://github.com/siinghim/spectre/releases/download/v2.6.0-preview.2/MARX-2.6.0-preview.2-ubuntu-amd64-bootstrap.deb) | 用 apt 安装，在终端输入 `marx`。完整版内置运行时，轻量版首次使用完整功能需联网下载运行时。用 `marx --offline` 直接打开练习。 |
| Android 8.0+ | [手机版 APK](https://github.com/siinghim/spectre/releases/download/v2.6.0-preview.2/MARX-2.6.0-preview.2-android.apk) | 安装即用，可离线练习、检索导读、记笔记，配置自己的 DeepSeek API 密钥后可对话和开圆桌。 |

手机端不含电脑端的项目记忆、MCP 工具、会前检索和外置文献库。两种语言的手册均含校验、首次模型配置、备份和卸载步骤。请保留原始安装包，不要分发含个人资料的已用目录。

## 从 GitHub 源码启动

安装带有 npm 的 Node.js（24.x 从 24.22.3 起，或 26.13.1 及以上），在仓库根目录运行以下命令。

```sh
npm install --ignore-scripts --no-audit --no-fund
node launch.mjs
```

Windows 用户也可以双击 **开始共读.cmd**。如需桌面窗口，在 Windows x64 上使用 PowerShell 7 运行 `& .\desktop\build.ps1`，再双击生成的 **MARX.exe**。构建步骤见[开发说明](docs/开发说明.md)。仓库不包含预编译的桌面程序、安装包、私人会话或本机文献库。

## 开始使用

| 用途 | 入口 |
| --- | --- |
| 打开 Windows 桌面端 | 双击 **MARX.exe**。首次运行按提示配置模型。 |
| 分析社会事件 | 在首页点「时事」编辑提问，或从首页「圆桌」、左栏「多智能体圆桌」进入讨论。 |
| 在浏览器中共读 | 双击 **开始共读.cmd**。与桌面版共用个人资料，请一次使用一个入口。 |
| 离线练习 | 打开 [共读练习.html](共读练习.html)，无需模型账号。 |
| 找网站或读原著 | 在客户端点「资源总览」，也可以打开[政治经济学导航](docs/MARX-政治经济学导航.html)。 |
| 查使用方法 | [使用指南](docs/使用指南.md) · [文献库管理](docs/语料管理.md) |

Windows 便携版内含 Node 与 Harness，完整解压到可写目录后启动。源码版需先安装运行环境，参阅[源码版安装说明](docs/使用指南.md#源码版安装和浏览器入口)。

## 多智能体圆桌

从 14 个学派中选择 2 至 5 席。各席共用 DeepSeek Harness（DSH）的默认模型，分别生成初评。选「两轮交锋」还可让各席读完初评再相互回应。主持人归纳分歧和需要查证的事实。MARX 负责安排发言，不创建 DSH 原生 Team 会话。

当前源码版会在本机分场保存圆桌。点「会议记录」可重开旧场，填写追问或留空，再点「追加一轮」。每次追加都会保留前面的发言和总结。3 席两轮加主持人预计调用 7 次，每追加一轮预计再调用 4 次。模型服务可能计费。

桌面端勾选「会前检索公开资料」后，可选 DSH 网页搜索或 OpenAlex 学术文献，输入公开关键词并点「立即检索」。搜索服务只收到检索词，DSH 可能另行计费。开会时，议题、材料、检索摘要和相关发言会发给模型服务商。旧版若没有「会议记录」，请在关闭窗口前导出纪要。详见[圆桌使用说明](docs/使用指南.md#多智能体圆桌)。

## 文件放在哪里

- **app** 存放智能体、界面、工具和书目。对话指令见 [tutor.md](app/tutor.md)，书目见 [catalog](app/catalog/)。
- **docs** 保存使用说明、资料导航和许可证。开发目录另有开发说明、验收记录与预览图。
- **desktop** 保存编译 Windows 窗口和安装程序用的 C# 源码、清单、图标、启动页插画和 PowerShell 脚本。**packaging/linux** 和 **android** 保存 Ubuntu 和 Android 构建文件。测试位于 **test**。使用发行包时无需另行下载这些目录。
- **发布包** 按版本存放本地构建的安装包、手册和校验值，未提交到仓库。请按设备选择对应的发行附件。

Windows 用户请将 MARX.exe、同目录下的三个 DLL、launch.mjs 和运行依赖一起保留。当前文献库可独立设置，程序不自动导入旧版本的文献。

## 个人资料

Windows 和源码版的会话、凭据和项目记忆保存在 .local-data。外置文献库通过 corpus.local.json 连接。Ubuntu 安装版使用当前用户的数据目录，Android 笔记保存在手机上。升级前请先退出程序，参照对应平台的手册备份。私有资料和签名密钥均不随发行包分发。

## 数据库与文献致谢

特别感谢[中文马克思主义文库](https://www.marxists.org/chinese/)和 [Marxists Internet Archive](https://www.marxists.org/) 的译者、校对者、数字化志愿者与维护团队。你们长期整理原著、标注版本、维护目录，让读者能够从 MARX 的一段解释回到原文，对照不同译本，查验引文的上下文。

也感谢以下开放数据库、公共文献库与研究团队。它们让我们能够把政治经济学问题放回具体的历史、劳动与分配数据中考察。

| 资源 | 在 MARX 中的用途 |
| --- | --- |
| [Open Library](https://openlibrary.org/) 与 [Project Gutenberg](https://www.gutenberg.org/) | 查找书名、作者、版本和电子书原页。 |
| [Crossref](https://www.crossref.org/) 与 [arXiv](https://arxiv.org/) | 核对论文题录、DOI 和预印本记录。 |
| [世界银行世界发展指标（WDI）](https://datatopics.worldbank.org/world-development-indicators/) 与 [国际劳工组织 ILOSTAT](https://ilostat.ilo.org/) | 比较就业、产业结构、收入分配与劳动收入占 GDP 的比重。 |
| [Penn World Table](https://www.rug.nl/ggdc/productivity/pwt/)、[World Inequality Database](https://wid.world/) 与 [Our World in Data](https://ourworldindata.org/) | 通过 Our World in Data 整理的序列，比较每小时劳动产出和最高收入 1% 人群的税前收入份额。 |
| Marquetti、Morrone 与 Miebach（2021）的 [Extended Penn World Tables 7.0](https://people.umass.edu/dbasu/Data/Documentation%20EPWT%207.0.pdf) | 研究劳动份额、利润率、资本折旧和产出资本比。 |

感谢 [Exploring Economics](https://www.exploring-economics.org/)、[CORE Econ](https://www.core-econ.org/)、[Econlib](https://www.econlib.org/) 和[斯坦福哲学百科](https://plato.stanford.edu/) 等项目提供多种学派的阅读材料。更多出处见[文献目录](app/catalog/international.json)与[网站导航](app/catalog/resource-sites.json)。部分网站只提供站外阅读入口。

引用数据时，请注明原始编制者、数据集、指标口径、版本与访问日期。引用译文时，请保留译者和版本信息。

## 许可

MARX 自有代码采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)。该版本明确将 Anthropic 及协议所定义的关联方等排除在授权范围之外。它属于源码可用许可，有别于标准 MIT 许可。完整授权范围和再分发条件见 [LICENSE](LICENSE)，模板来自 [The Shop 发布的 MITNC-1.0](https://github.com/the-shop/mitnc/blob/main/versions/MITNC-1.0/LICENSE)。

第三方代码、依赖、原著、译文和数据集各自适用其原有许可或使用条款。随项目分发的第三方声明见 [app/vendor](app/vendor/) 和 [docs/licenses](docs/licenses/)。
