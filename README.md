# Bookie

移动端优先的本地个人账本，可记录收支、查看统计和管理订阅。

## 启动

使用 Node.js 20.19+（20.x）或 22.12+ 和 npm。

```sh
npm ci
npm run dev
```

打开终端显示的本地网址。

| 命令 | 用途 |
| --- | --- |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm run build` | 检查类型并生成生产构建 |
| `npm run preview` | 预览生产构建 |

`src/pages` 存放各页面，`src/ui` 存放共享控件，`src/data` 存放数据模型、业务规则与本地存储。
