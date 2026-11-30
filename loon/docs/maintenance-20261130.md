# Shiina Loon 插件维护与发布流程

更新基准（2026-11-30）：Shiina 插件内容版本 **v0.8.2**；兼容订阅文件名仍为 \`shiina-adblock-supplement-v0.8.0.plugin\`。手机显示 v0.8.2 是正确的。此文件名是历史入口，发布补丁时保持不变。

## 现行结构与职责

- 奶思：\`https://raw.githubusercontent.com/fmz200/wool_scripts/main/Loon/plugin/blockAds.plugin\`，负责通用广告拦截。上游 \`main\` 更新可能改变行为，检查时记录实际下载的版本和 SHA。
- Shiina：\`https://raw.githubusercontent.com/ShiinaWong/stash-configs/main/loon/shiina-adblock-supplement-v0.8.0.plugin\`，负责经核对的增量接口、网页净化及搜索指令。切勿将现有旧入口 \`shiina-adblock-supplement.plugin\` 当成当前入口，它保留 v0.7.2 用于历史回退。
- 主模板 \`loon/mars/Loon_奶思家宽_2026.11.25-r6.template.conf\` 同时启用奶思、Shiina 和家宽出口检测插件；后者独立，不参与去广告脚本。
- 不提交手机的私人订阅、代理节点、证书、Cookie、Token 或完整原始抓包。

## 每次更新

1. 从 \`main\` 建维护分支，记录 Git commit、奶思快照 SHA 与当前 Shiina 版本，先备份原始插件。
2. 根据抓包将规则归类：奶思已处理、Shiina 特有、两者重叠、待手机实测。优先按具体 host+path 匹配，避免整域拦截共享业务域名。
3. 新增/修改开关时，核对 \`[Argument]\`、\`[Rule]\`、\`[Rewrite]\`、\`[Script]\` 与 \`[Mitm]\`。同一路径被两个 response 脚本处理时应人工审查响应体兼容性。
4. 执行 \`node loon/tools/check-supplement.cjs\` 和 \`node --test loon/tests/*.test.cjs\`。如果已有奶思原始文件，在本地执行 \`node loon/tools/check-supplement.cjs --milk /path/to/blockAds.plugin\`，额外提示完全相同的 URL 正则；部分重叠仍需人工比对。
5. 对新增规则做至少一个应命中的 URL 和一个相邻正常业务 URL 测试；响应脚本测试异常 JSON、空 body、非 200 和重复执行。确认真实手机上的广告展示及业务功能。
6. 修改插件时，**同步更新文件头版本、\`#!desc\`、日期、最近变更说明和 \`loon/CHANGELOG.md\`**。纯维护文档或 CI 调整不提高插件版本。
7. 发 PR 审阅与测试，通过后合并。Loon 原订阅地址保持不变；在 Loon 中刷新插件并确认显示版本。记录反馈和回退方法。

## 版本与回退

- 当前 v0.8.2 内容在历史命名的稳定 URL 上更新。不要因 URL 中的 v0.8.0 误判手机版本。
- 旧入口 \`shiina-adblock-supplement.plugin\` 是 v0.7.2 快照，不自动跟随现行新功能。
- 有问题时优先关闭对应功能开关；必要时从 GitHub 历史提交恢复本次修改之前的内容，或回退到经过验证的配置备份。
- 当前主模板名称 \`r6\` 与补充插件的 \`v0.8.2\` 是两套独立版本序列，只有主配置实际变更时才增加 r 版本。
- 静态检查能发现完全重复与明显引用问题；路径包含关系、规则优先级、上游动态变更和真实网络效果需要额外验证。
