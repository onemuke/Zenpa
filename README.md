![ZENPA · 钱波，给记账换个频道！纯本地，数据随时导出。](docs/images/cover.png)

<h1 align="center">ZENPA · 钱波</h1>

<p align="center">
  一款游戏风的 Android 本地账本。无需注册，离线可用。
</p>

<p align="center">
  <a href="https://github.com/onemuke/Zenpa/releases">版本发布</a> ·
  <a href="https://github.com/onemuke/Zenpa/issues">问题反馈</a> ·
  <a href="LICENSE">MIT 许可</a>
</p>

<p align="center">
  <img src="docs/images/zenpa.webp" width="23%" alt="钱波频道的收支小票">
  <img src="docs/images/entry.webp" width="23%" alt="快捷模板与记账分类">
  <img src="docs/images/contracts.webp" width="23%" alt="订阅契约卡册">
  <img src="docs/images/gear.webp" width="23%" alt="游戏与数码装备收藏柜">
</p>

## 功能一览

- **快速记账**　从桌面小组件开始记账，固定支出用模板一键入账。
- **收支与预算**　滑动电视换台看收支，用五维图查消费明细，按分类设预算。
- **订阅日历**　把会员收进契约卡册，查看扣费日期和金额，设置续费提醒。
- **装备收藏柜**　算算游戏和设备的日均成本，卖掉后自动扣除回收金额。
- **账本迁移**　可直接导入鲨鱼记账的 CSV，换机时用 ZIP 备份恢复账单和图片。

账单和图片保存在本机，可随时导出 CSV 账单或完整 ZIP 备份。检查更新时会联网访问 GitHub。

<details>
<summary><strong>开发指南 · 本地运行与 Android 打包</strong></summary>

### 本地运行

建议使用 Node.js 22.12+ 和 npm。在项目根目录运行以下命令，打开终端显示的网址。

```sh
npm ci
npm run dev
```

手机预览用 `npm run dev -- --host`，在同一 Wi-Fi 下打开 `Network` 地址。

| 命令 | 用途 |
| --- | --- |
| `npm run typecheck` | 检查类型 |
| `npm test` | 运行测试，需 Chrome 或 Chromium |
| `npm run build` | 构建 Web 应用 |
| `npm run preview` | 预览生产构建 |

### Android 打包

准备 JDK 21、Android SDK Platform 36 和 Build Tools 36.0.0。在 `android/local.properties` 中设置 `sdk.dir`，参照[签名配置示例](android/keystore.properties.example) 创建 `android/keystore.properties`。

| 命令 | 用途 |
| --- | --- |
| `npm run android:sync` | 构建并同步到 Android 工程 |
| `npm run android:apk` | 生成签名 APK |
| `npm run android:install` | 通过 ADB 安装已生成的 APK |

安装包位于 `android/app/build/outputs/apk/release/app-release.apk`。

</details>

---

Made by **ONEMuke** · [B 站](https://space.bilibili.com/34633617) · [GitHub](https://github.com/onemuke) · [X](https://x.com/OneMuke923)

自有代码与界面素材采用 [MIT 许可](LICENSE)，不含商标权。详见[素材说明](docs/ATTRIBUTION.md)与[第三方声明](public/NOTICES.txt)。
