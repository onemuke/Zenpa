# 钱波的素材与依赖

## 授权范围

钱波自有代码、插画、图标和动画按 [MIT 许可](../LICENSE)分发。复用时请保留版权及许可声明。ZENPA、钱波及图形标识的商标权不在许可范围内，衍生版本不应暗示由原作者发布或背书。第三方素材及宣传片不在上述 MIT 授权范围内。

## 字体

三套字体使用 SIL Open Font License 1.1。下表链接到随源码保留的版权声明及许可全文。

| 上游 | 随包文件 | 版权与许可 |
| --- | --- | --- |
| [Rubik](https://github.com/google/fonts/tree/main/ofl/rubik) | Rubik-BlackItalic.woff2 | [Rubik Project Authors](../src/assets/fonts/Rubik-OFL.txt) |
| [Ma Shan Zheng](https://github.com/google/fonts/tree/main/ofl/mashanzheng) | MaShanZheng-Subset.woff2，山水频道使用的字形子集 | [Ma Shan Zheng Project Authors](../src/assets/fonts/MaShanZheng-OFL.txt) |
| [Rubik Distressed](https://github.com/google/fonts/tree/main/ofl/rubikdistressed) | RubikDistressed-Subset.woff2，山水频道使用的字形子集 | [Rubik Filtered Project Authors](../src/assets/fonts/RubikDistressed-OFL.txt) |

## 图标与声音

工具按钮使用 [Phosphor Icons](https://github.com/phosphor-icons/react)（MIT）。生产构建只保留使用的粗体和填充图形。品牌贴纸位于 `src/assets/icons/brand-*.webp`，对应服务见[图标目录](../src/data/icon-catalog.ts)。第三方名称和标识用于识别用户记录的服务，相关权利归各权利人，项目不代表这些品牌，也不授予其商标使用权。

应用内按键音由 [Web Audio](../src/native/feedback.ts) 实时合成。应用安装包不包含宣传片及其配乐。

## 更新声明

[随包声明](../public/NOTICES.txt)汇总项目许可、字体、npm 非开发依赖、Vite 预加载代码以及 Android Release 依赖。相同文本合并列出组件名和版本。Android 声明包含 [Ionic Filesystem](https://github.com/ionic-team/ion-android-filesystem/blob/2.0.0/LICENSE) 的 MIT 许可和 [Apache Cordova NOTICE](https://github.com/apache/cordova-android/blob/14.0.1/NOTICE)。

更新依赖或字体时，先核对新增或变更组件的 LICENSE、NOTICE 及上游条款。Android 工程同步且 Release 依赖已缓存后，在项目根目录运行 `node scripts/third-party-notices.mjs`，检查生成文件的差异，再构建分发包。常规 Web 构建直接使用仓库内的声明文件。
