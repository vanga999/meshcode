# Meshcode

[English](README.md) · 简体中文

从代码变更，理解业务变化。

Meshcode 是面向个人开发者的 AI 代码评审桌面工具。选择一个 Git 仓库或一组仓库的版本，追踪变更影响的调用方、下游行为和业务规则，生成可回到源码核对的报告。也可以直接询问现有系统的业务逻辑。

当前为 macOS 桌面开发版。设计文档包含尚未实现的功能。

## 本地启动

需要 Node.js 24.15 或更新版本、pnpm 12 和 Git。

```sh
pnpm install
pnpm exec install-electron
pnpm dev
```

1. 添加可信 Git 仓库，或选择父目录，从直接子目录中勾选仓库组成项目组。
2. 在「历史」中单击提交，按住 Shift 点击另一条提交可设置基线。选择「工作区」查看未提交改动。
3. 在「评审」中分别选择各仓库的版本。「上下文」提供引用线索，「排除」跳过对应仓库。已提交的目标版本可以保存为快照。
4. 在「评审员」中配置一个连接。填写可信且已登录的 Codex 或 Claude Code 可执行文件绝对路径，也可以配置 OpenAI 兼容接口的基础地址、模型和可选密钥。地址包含版本前缀，应用自动追加 `/chat/completions`。切换端点会清除已存密钥。
5. 预览并编辑材料后发送。「报告」在本地保存输入和回复，支持一起导出为 Markdown。没有变更时也可以在「探索」中搜索源码并提问。

**隐私和限制**　本地 CLI 也可能使用云服务。请只打开可信仓库并使用可信程序，发送前检查敏感内容。API 密钥使用 Electron 安全存储，评审输入和报告在本地以明文保存。应用抽取部分差异，在固定提交中搜索文本引用。工作区的引用搜索使用 HEAD。依赖图自动使用内置 dependency-cruiser 分析已提交的 JS/TS 文件，并匹配每仓最多 60 个 npm、Maven 和 Go 清单中的声明。调用关系和 AI 引用需人工核实。

运行 `pnpm test` 执行测试，运行 `pnpm build` 检查类型并构建桌面版。

## 文档索引

- [产品设计与桌面交互](docs/product.zh-CN.md)
- [技术方案与只读边界](docs/architecture.zh-CN.md)
- [版本计划与验收场景](docs/acceptance.zh-CN.md)
- [多仓库评审报告示例](docs/example-review.zh-CN.md)

[MIT License](LICENSE)

## Skills

通过侧栏 Skills 导入本地或 GitHub 指令，按项目组合评审能力，或自定义依赖图。详见[使用指南与权限说明](docs/skills.zh-CN.md)。
