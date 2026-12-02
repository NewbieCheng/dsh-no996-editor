<!-- doc
id: release-candidate-checklist
reader: 发版人（用户本人）
fact-source: 实测 npm run check、scripts/pack-tgz.mjs 产物、CHANGELOG.md、docs/STATE.md
checked: 0.22.0
rot-if: 版本号、打包方式或发布流程变化
-->

# 发布候选清单（0.22.0 + 本批改动）

> 本批改动**没有**升版本、没有提交、没有打 tag、没有发布。下表的数字都是本机实测，重跑可复现。

## 1. 现在的事实

| 项 | 实测 |
|---|---|
| 全量测试 | 932 项，929 通过、3 跳过、0 失败 |
| 补丁系列 | 79 个，与 `vendor/official-shell/manifest.json` 一致 |
| 文档检查 | 通过（1 条与本批无关的旧版本警告） |
| 发布 tarball | 87.6 MB（裁剪前 113.7 MB；已剔除两个 3D 立体翻页书模板） |
| 变更草稿 | `CHANGELOG.md` 的「未发布」一节 |
| 版本号 | 仍为 0.22.0 |

## 2. 发布前必须由你决定的三件事

1. **首发模板内容**：三套候选、授权写法、托管地址 —— 见[首发方案](template-market-first-release.md)，三处〔待你确认〕。
2. **包体是否继续砍**：可再删 14.2 MB 的普通版 wasm，前提是先在隔离浏览器关掉 webgpu 跑一次本地视觉验证；不做验证就删有把本地视觉打死风险。
3. **版本号**：0.22.1（补丁）还是 0.23.0（带新功能）——本批新增了模板槽位、`.motion` 导入、开屏常用语，按语义化版本应走次版本号。

## 3. 发版动作（你来执行）

```bash
npm run check                 # 必须绿
node scripts/pack-tgz.mjs --out-dir dist   # 出 tarball，核对体积
# 改 package.json 的 version
git add -A && git commit -m "chore: 0.23.0"
git tag v0.23.0 && git push origin main --tags
npm publish --registry https://registry.npmjs.org/
```

## 4. 发布后自检

- [ ] `npm view @newbiecheng/dsh-no996-editor@<新版本> dist.unpackedSize` 与本地 tarball 相符。
- [ ] 在干净环境安装一次，确认 Studio 能启动、模板库能打开。
- [ ] 新建对话时三句常用语出现；空项目点任意一句只填入草稿、不自动发送。
- [ ] 用历史项目建一个模板，再用它创建新项目。
- [ ] `.motion` 导入能显示保真度徽章。
- [ ] 封面「生成画面」可用；「让 agent 设计整张」保持禁用。

## 5. 回滚

- npm 24 小时内可 `npm unpublish` 单个版本；超过则发补丁版本撤回。
- 本机安装可回退到上一个版本号，不影响用户既有影片、会话与模板。
