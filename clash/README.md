# Clash 去广告订阅

适用于支持「模块」的 Clash for iOS、iPadOS 和 macOS。首次适配于 2026-12-13。

## 应用内过滤

在 iPhone 首页点左上角的配置名，进入「配置中心 → 模块 → 添加模块 → 链接」。按下表顺序添加前两项。如果已经导入带有相同链接的备份，可以直接长按模块选择「更新」。

| 模块 | 用途 | 订阅地址 |
| --- | --- | --- |
| Shiina 应用广告补充 | 微信文末、微博及其他应用的专项规则，放在奶思之前 | [shiina.plugin](https://raw.githubusercontent.com/ShiinaWong/stash-configs/main/clash/modules/shiina.plugin) |
| 奶思广告净化 | 开屏、信息流、视频和小程序 | [naisi.plugin](https://raw.githubusercontent.com/ShiinaWong/stash-configs/main/clash/modules/naisi.plugin) |
| 金融医保与政务广告 | 涉及支付、金融和政务服务，建议默认跳过 | [sensitive.plugin](https://raw.githubusercontent.com/ShiinaWong/stash-configs/main/clash/modules/sensitive.plugin) |

手动从链接添加的模块会立即启用，并对所有配置生效。请先停用相同用途的旧副本。模块包含远程脚本，可读取匹配到的请求与响应。启用前请检查脚本来源及各模块末尾的主机名清单。

改写 HTTPS 内容需要启用「HTTPS 解密」并在设备上安装、信任 Clash 自己生成的模块证书。域名和 IP 拦截可单独使用。详见 [Clash 模块与 HTTPS 解密](https://clash.md/zh/guide/modules)。

## 网络层过滤

以下为可合并到现有配置的片段。保留已有直连例外，将这些广告规则放在通用地区分流与 MATCH 之前。示例中的 REJECT 可换成配置中已有的广告策略组。若同时使用其他大范围广告列表，优先放行微信素材、微博等共享域名，交给模块按请求路径过滤。

```yaml
rule-providers:
  R8-Loon-Domains:
    type: http
    behavior: domain
    format: yaml
    url: https://raw.githubusercontent.com/ShiinaWong/stash-configs/main/clash/rules/domains.yaml
    interval: 86400
  R8-Loon-IPs:
    type: http
    behavior: ipcidr
    format: yaml
    url: https://raw.githubusercontent.com/ShiinaWong/stash-configs/main/clash/rules/ipcidr.yaml
    interval: 86400
  R8-Loon-Extra:
    type: http
    behavior: classical
    format: yaml
    url: https://raw.githubusercontent.com/ShiinaWong/stash-configs/main/clash/rules/other.yaml
    interval: 86400
rules:
  - RULE-SET,R8-Loon-Domains,REJECT
  - RULE-SET,R8-Loon-Extra,REJECT,no-resolve
  - RULE-SET,R8-Loon-IPs,REJECT,no-resolve
```

## 更新与来源

订阅地址指向本目录的 main 分支。客户端按更新间隔检查这里的发布版本，iOS 的实际检查时间随系统调度而变化。外部脚本按各自地址单独更新。上游插件的新增规则、开关和主机名需经过适配、检查并重新发布。

- 奶思（fmz200）的 [blockAds.plugin](https://github.com/fmz200/wool_scripts/blob/main/Loon/plugin/blockAds.plugin) 和 [rejectAd.list](https://github.com/fmz200/wool_scripts/blob/main/Loon/rule/rejectAd.list)。保留原作者和脚本来源，调整部分重写语法、去重、移除安全浏览和证书吊销检查相关的拦截，并把敏感站点分组。
- ShiinaWong 的 [Loon 补充插件 v0.8.2](../loon/shiina-adblock-supplement-v0.8.0.plugin)。选取去广告相关条目，整合重叠的规则。相关贡献者包括 ddgksf2013、rssvcn 与 zmqcherish。
- 本目录适配文件采用 [GNU GPL 第 3 版](LICENSE)。引用的外部脚本由其各自维护者发布。
