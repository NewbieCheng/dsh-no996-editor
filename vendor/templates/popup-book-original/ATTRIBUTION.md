# Pop-up Book Constraints · 原作完整版

原作：[nolangz / popup-book-constraints](https://github.com/nolangz/popup-book-constraints)，固定提交 `2663a5e071e847894c6b3162e1a0bb37859c0e49`，经作者授权集成和再分发。

- 原作画面沿用该提交的 3D 纸景、插画生成、定格/后期与镜头时间表。OpenFilm 编译器只把它们打包成离线脚本，并接管时间轴寻帧。纸带字幕保持原文和时间窗，改用本地 DOM 驱动。
- 纸艺拟音和八音盒配乐是原作中两条未经裁剪、混音或转码的 WAV。
- Three.js r181：MIT，见 [许可证](assets/THREE-LICENSE.txt)。
- Noto Serif SC 和 Long Cang：SIL Open Font License 1.1，见 [Noto Serif SC](assets/fonts/OFL-notoserifsc.txt) 与 [Long Cang](assets/fonts/OFL-longcang.txt)。Special Elite：Apache 2.0，见 [许可证](assets/fonts/APACHE-SpecialElite.txt)。字体是原版使用的本地字形子集，新增字幕字形会用系统字体补齐。

原作保持 16:9，不补裁竖版。3D 道具在同一个 Canvas 场景里，字幕和声音分层；定格参数可修改项目的 `assets/settings.js`。需要换图、重排章节或竖屏时，选「立体翻页书」卡片版。
