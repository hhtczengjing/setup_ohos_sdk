# ncc 打包与分发文档

本仓库已经完成 ncc 迁移。当前 Action 直接运行提交到仓库中的 `dist-ncc/index.js`，运行时为 `node24`；`dist/` 只是 TypeScript 编译中间产物，不纳入 git。

> **仓库名提醒**：Action 引用为 `hhtczengjing/setup_ohos_sdk@v1`，其中 `setup` 与 `ohos` 之间是下划线。`setup-ohos-sdk` 是 npm 包名，不是 GitHub 仓库名。

## 当前开发流程

```bash
npm ci --ignore-scripts
npm run build
npm run lint
npm run test:ci
npm run package
```

修改 `src/` 或依赖后，需要将生成的 `dist-ncc/` 一并提交。完整的开发、CI 和发布说明见 [DEVELOPMENT.md](./DEVELOPMENT.md)。

## 文档导航

### 当前有效

- [DEVELOPMENT.md](./DEVELOPMENT.md) — 当前开发、测试、打包、发布流程
- [../TEST_CONFIG.md](../TEST_CONFIG.md) — 测试配置、真实 manifest 集成测试和平台名称映射
- [../README.md](../README.md) — Action 使用方法、输入输出、环境变量和故障排查

### 历史归档

以下文档记录迁移前的方案评估和迁移步骤，其中“当前方案”“建议迁移”等表述仅指当时的状态，不应作为现在的操作指南：

- [DISTRIBUTION_METHODS.md](./DISTRIBUTION_METHODS.md) — 分发方式对比与当时的迁移建议
- [NCC_EXPLANATION.md](./NCC_EXPLANATION.md) — ncc 原理、历史配置示例和 FAQ
- [NCC_QUICK_GUIDE.md](./NCC_QUICK_GUIDE.md) — 迁移前的快速对比与步骤

## 当前产物

```text
setup_ohos_sdk/
├── src/                    # TypeScript 源代码
├── dist/                   # tsc 输出，已被 .gitignore 忽略
├── dist-ncc/               # ncc 生成并提交的 Action 运行文件
│   ├── index.js            # action.yml 指定的入口
│   └── ...                 # 其他运行时 chunk（如有）
├── action.yml              # runs.using: node24, main: dist-ncc/index.js
└── package.json            # build/package/prepare 脚本
```

CI 的 `verify-dist` 任务会重新执行构建和打包，并检查 `dist-ncc/` 是否存在未提交差异。
