# ZENPA · 钱波品牌规范

## 项目更名记录

2026-12-12，项目由 **Bookie** 更名为 **ZENPA · 钱波**。两者指向同一个记账项目。当前工作区目录名 `Bookie` 和早期任务单中的旧称用于定位历史资料。后续界面、图稿、代码与文档统一使用下表中的名称。

| 使用场景 | 写法 |
| --- | --- |
| 英文品牌、开屏字标 | **ZENPA** |
| 中文产品名、Android 桌面名称 | **钱波** |
| 中英文合称 | **ZENPA · 钱波** |
| 网页标题 | 钱波 ZENPA · 个人账本 |
| npm 包名、IndexedDB 数据库名 | `zenpa` |
| Android 应用 ID 与命名空间 | `app.zenpa.android` |
| JSON 备份格式标识 | `zenpa-backup` |
| Android 自动备份目录 | `Documents/Zenpa/` |

ZENPA 是原创组合词。ZEN 取自 Zeni「銭」，PA 取自 Denpa「電波」。中文名「钱波」把记账和电波联系起来，复古电视是品牌的核心图形，含义为“感受金钱的电波”。

Android 包名由 `app.bookie.android` 变更为 `app.zenpa.android`。系统将两者视为独立应用，各自保存本地数据。钱波的备份导入按 [备份格式定义](../src/data/backup.ts) 校验 `zenpa-backup`。

## LOGO 与资源

![钱波桌面图标](../android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png)

- **桌面图标**采用纯明黄 `#FFE000` 背景和倾斜的复古电视。暖白屏幕以金币为眼睛，出票口吐出小票。右侧排列银色旋钮、玫红指示灯和扬声器格栅。
- **开屏与「我的 → 关于钱波」组合标志**在电视下方叠放全大写 ZENPA。字标压在底脚前方，整体向右上倾斜，使用白色粗体字面、黑色描边和玫红偏移阴影。P 的内孔亮起青、黄、玫红三色电视彩条。

| 调整对象 | 实现位置 |
| --- | --- |
| 电视原图 | [zenpa-tv.webp](../src/assets/zenpa-tv.webp) |
| 组合标志、字母轮廓和 P 内彩条 | [Startup.tsx](../src/ui/Startup.tsx) 中的 `letters`、`startup-title` 和 `startup-testcard` |
| 比例、位置和动画节奏 | [startup.css](../src/styles/startup.css) 中的 `.startup-*` |
| Android 自适应图标 | [图层定义](../android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml)、[彩色前景](../android/app/src/main/res/drawable-xxxhdpi/ic_launcher_foreground.png)、[单色图形](../android/app/src/main/res/drawable/ic_launcher_monochrome.xml) |
| 常规与圆形图标 | [Android 资源目录](../android/app/src/main/res/) 下各密度的 `mipmap-*/ic_launcher.png` 和 `ic_launcher_round.png` |
| 网页图标 | [index.html](../index.html) 引用的 `mipmap-mdpi/ic_launcher.png` |

## 启动体验

冷启动时同步加载账本，静音播放约 1.05 秒。电视弹入、亮屏调频、从出票口送出小票、ZENPA 从左下方入场，最后彩条斜切进入明细页。核对组合标志时，在 390 × 844 视口查看约 720 毫秒处的画面。

后台返回保留原页面。桌面小组件的「记一笔」直达分类选择。系统或应用开启减少动效时直接进入目标页面。

启动分流见 [App.tsx](../src/App.tsx) 和 [MonthWidgetPlugin.java](../android/app/src/main/java/app/zenpa/android/MonthWidgetPlugin.java)，动效偏好见 [animation.tsx](../src/ui/animation.tsx)。
