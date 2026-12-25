# ZENPA · 钱波

移动端优先的本地个人账本，可记录收支、查看统计和管理订阅。

## 启动

使用 Node.js 20.19+（20.x）或 22.12+ 和 npm。

```sh
npm ci
npm run dev
```

打开终端显示的本地网址。

## 手机预览

让手机和电脑连上同一个 Wi-Fi，在项目目录运行：

```sh
npm run dev -- --host
```

在手机浏览器打开终端 `Network` 一行显示的地址。

| 命令 | 用途 |
| --- | --- |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm run build` | 检查类型并生成生产构建 |
| `npm run preview` | 预览生产构建 |

## Android 打包

准备 Node.js 22.12+、JDK 21、Android SDK Platform 36 和 Build Tools 36.0.0。将 `sdk.dir` 写入 `android/local.properties`，再用 `android/keystore.properties.example` 配置本机签名。

| 命令 | 用途 |
| --- | --- |
| `npm run android:sync` | 构建网页并同步到 Android 工程 |
| `npm run android:apk` | 生成已签名的 Release APK |
| `npm run android:install` | 用 ADB 安装 Release APK |

`src/pages` 存放各页面，`src/ui` 存放共享控件，`src/data` 存放数据模型与本地存储，`android` 存放原生工程。

## 许可与素材

钱波的自有代码与自有界面素材采用 [MIT 许可](LICENSE)。许可不授予商标使用权，也不代表对衍生版本的官方背书。

第三方字体、组件和品牌标识的权利归各自权利人，详见[素材说明](docs/ATTRIBUTION.md)。Android 版可在「我的 → 关于钱波 → 开源许可」中离线查看[许可与版权声明](public/NOTICES.txt)。
