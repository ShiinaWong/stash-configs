"use strict";
const {readNaisi} = require("./naisi.cjs");
const assert = require("node:assert/strict");
const {test, before} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const plugin = fs.readFileSync(path.join(__dirname, "../shiina-adblock-supplement-v0.8.0.plugin"), "utf8");
const upstreamURL = "https://raw.githubusercontent.com/ddgksf2013/Scripts/0cddbb6bc31344315afba773ebb4e7ce29f7fd8f/weibo_json.js";
const expectedBlob = "2e2fcb24a34b6b60ea9b23c1af049947660e0061";
let source, milk;
before(async () => {
  milk = await readNaisi();
  let bytes;
  if (process.env.WEIBO_UPSTREAM_SCRIPT) {
    bytes = fs.readFileSync(process.env.WEIBO_UPSTREAM_SCRIPT);
  } else {
    const response = await fetch(upstreamURL, {signal: AbortSignal.timeout(15000)});
    assert.equal(response.status, 200, "Pinned author script must be available");
    bytes = Buffer.from(await response.arrayBuffer());
  }
  const sha = crypto.createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
  assert.equal(sha, expectedBlob, "Test the exact script used by the plugin");
  source = bytes.toString("utf8");
});
function entries(prefix) {
  return plugin.split("\n").filter(line => line.startsWith(prefix) && line.includes("weibo_intl")).map(line => {
    const start = line.indexOf("~= /") + 4;
    const end = line.indexOf("/ ", start);
    assert.ok(start >= 4 && end > start);
    return {line, regex: new RegExp(line.slice(start, end))};
  });
}
const responses = entries("response if");
const scripts = responses.filter(e => e.line.includes("then script("));
const bodyRewrites = responses.filter(e => e.line.includes("then response.json.jq("));
const rewrites = entries("request if");
function matches(url, {enabled = true, feed = true, status = 200} = {}) {
  return scripts.filter(entry => enabled && status === 200 &&
    (feed || !entry.line.includes("weibo_intl_feed")) && entry.regex.test(url));
}
function run(url, data) {
  const outputs = [], logs = [];
  vm.runInNewContext(source, {
    $request: {url},
    $response: {status: 200, body: typeof data === "string" ? data : JSON.stringify(data)},
    $done: value => outputs.push(value),
    console: {log: value => logs.push(String(value))}
  }, {timeout: 1000});
  assert.equal(outputs.length, 1);
  assert.deepEqual(logs, []);
  return outputs[0].body;
}
const preload = "https://bootrealtime.uve.weibo.com/v1/ad/preload";
const coopen = "https://weibointl.api.weibo.cn/portal.php?a=get_coopen_ads";
const openApp = "https://weibointl.api.weibo.cn/portal.php?a=open_app";

test("remaining Weibo responses use the reviewed script and precise MitM hosts", () => {
  assert.equal(scripts.length, 6);
  assert.equal(rewrites.length, 2);
  for (const {line} of scripts) {
    assert.ok(line.includes('script("' + upstreamURL + '")'));
    assert.ok(line.includes("requires_body=true"));
    assert.ok(line.includes("enable=" + "$" + "{weibo_intl}"));
    assert.ok(line.includes("$" + "{response.status} == 200"));
  }
  assert.ok(!plugin.includes("weibo-intl-ad-clean.js"));
  assert.ok(!plugin.includes("new.vip.weibo.cn"));
  const hosts = plugin.match(/^hostname = (.+)$/m)[1].split(", ");
  assert.deepEqual(hosts.filter(host => /weibo\.(?:cn|com)$/.test(host)), [
    "bootrealtime.uve.weibo.com", "weibointl.api.weibo.cn", "weibointl.api.weibo.com",
    "api.weibo.cn", "api.weibo.com", "mapi.weibo.cn", "mapi.weibo.com"
  ]);
});

function verifyOwner(url, owner) {
  const ours = [...matches(url), ...rewrites.filter(e => e.regex.test(url))];
  const base = [...milk.domainHits(new URL(url).hostname), ...milk.urlHits(url)];
  const json = bodyRewrites.filter(e => e.regex.test(url));
  assert.equal(json.length, owner === "body" ? 1 : 0, url);
  assert.equal(ours.length, owner === "supplement" ? 1 : 0, url);
  assert.equal(base.length > 0, owner === "base" || owner === "body", url);
  if (owner === "body") assert.deepEqual(milk.urlHits(url), milk.scriptHits(url), url);
}

test("only Naisi handles the SDK, bootpreload and biz hosts, including its suffix rules", () => {
  const rules = plugin.split("\n").filter(l => /^DOMAIN/.test(l));
  assert.deepEqual(rules, ["DOMAIN,pica-ad-api.diwodiwo.xyz,REJECT", "DOMAIN-SUFFIX,api.touch-moblie.com,REJECT"]);
  for (const h of ["pica-ad-api.diwodiwo.xyz","api.touch-moblie.com","child.api.touch-moblie.com"]) {
    assert.deepEqual(milk.domainHits(h), []);
  }
  for (const path of ["sdkapp.uve.weibo.com/interface/sdk/sdkad.php",
    "sdkapp.uve.weibo.com/interface/sdk/sdkconfig.php", "wbapp.uve.weibo.com/wbapplua/wbpullad.lua",
    "bootpreload.uve.weibo.com/v1/ad/preload", "bootpreload.uve.weibo.com/v1/ad/realtime",
    "boot.biz.weibo.com/v2/ad/preload", "adstrategy.biz.weibo.com/config"]) {
    const u = "https://" + path;
    assert.ok(milk.domainHits(new URL(u).hostname).some(r=>r.policy === "REJECT"), u);
    verifyOwner(u, "base");
    verifyOwner(u + "?sample=1", "base");
  }
});

test("new and legacy rules partition realtime, preload and SDK URLs by host and version", () => {
  for (const scheme of ["http","https"]) {
    for (const v of ["1","2","3","10","20"]) {
      const boot = scheme + "://bootrealtime.uve.weibo.com/v" + v + "/ad/";
      verifyOwner(boot + "realtime?x=1", v.length === 1 ? "base" : "supplement");
      verifyOwner(boot + "preload", "supplement");
      for (const host of ["api.weibo.cn","api.weibo.com","mapi.weibo.cn","mapi.weibo.com"]) {
        const prefix = scheme + "://" + host + "/" + v + "/";
        for (const q of ["", "?", "?sample=1"]) {
          verifyOwner(prefix+"ad/preload"+q, host === "api.weibo.cn" && v === "2" ? "base" : "supplement");
          verifyOwner(prefix+"ad/weibointl"+q, host.startsWith("api.") && v.length === 1 && q ? "base" : "supplement");
        }
      }
    }
  }
});

test("version 2 feeds and v_f numeric card filters stay with Naisi, other variants have a single owner", () => {
  for (const v of ["1","2","3","10","20"]) {
    for (const host of ["api.weibo.cn","api.weibo.com","mapi.weibo.cn","mapi.weibo.com"]) {
      const prefix = "https://" + host + "/" + v + "/";
      for (const path of ["statuses/friends/timeline","statuses/friends_timeline","statuses/unread_friends_timeline",
        "statuses/unread_hot_timeline","groups/timeline","statuses/container_timeline",
        "statuses/container_timeline_topic","statuses/video_mixtimeline","cardlist"]) {
        const owner = v !== "2" ? "supplement" : path === "statuses/friends_timeline" ? "body" : "base";
        for (const q of ["","?sample=1"]) verifyOwner(prefix + path + q, owner);
      }
      for (const q of ["?v_f=1","?v_f=12&lang=en","?v_f=A","?lang=en&v_f=1"]) {
        const handled = v === "2" || (host.startsWith("api.") && v.length === 1 && /^\?v_f=\d/.test(q));
        verifyOwner(prefix + "cardlist" + q, handled ? "base" : "supplement");
      }
    }
  }
});

test("the v2 underscore route uses a guarded JSON rewrite instead of a competing response script", () => {
  assert.equal(bodyRewrites.length, 1);
  assert.equal(responses.length, scripts.length + bodyRewrites.length);
  const {line, regex} = bodyRewrites[0];
  for (const term of ["${weibo_intl} == true", "${weibo_intl_feed} == true", "${response.status} == 200"]) {
    assert.ok(line.includes(term+" &&") || line.includes(term+" then"), term);
  }
  assert.ok(!line.includes("||"));
  for (const h of ["api.weibo.cn","api.weibo.com","mapi.weibo.cn","mapi.weibo.com"]) {
    const url = "https://" + h + "/2/statuses/friends_timeline";
    verifyOwner(url, "body");
    verifyOwner(url + "?count=20", "body");
    assert.equal(milk.scriptHits(url).length, 1);
    for (const u of [url + "_extra", url + "/archive", url.replace("friends_", "friends/"),
      url.replace("/2/", "/20/"), url.replace(h,h+".example.test"), "https://example.test/?next="+url]) {
      assert.equal(regex.test(u),false,u);
    }
  }
});

test("friends_timeline filters marked ads, preserving normal posts, metadata and errors", t => {
  const {spawnSync} = require("node:child_process");
  const jq = bodyRewrites[0].line.match(/then response\.json\.jq\(`(.+)`\)$/)[1];
  const normal = {text:"讨论广告的普通内容", idstr:"1234567890123456789", promotion:{type:"normal"}};
  const keep = [normal, {unknown:true}, null, 1, {promotion:"other"}];
  const ads = [{mblogtypename:"广告"}, {mblogtypename:"热推"}, {promotion:{type:"ad"}},
    {page_info:{actionlog:{source:"ad"}}}, {content_auth_info:{content_auth_title:"广告"}}];
  const sample = {statuses:[...ads,...keep], ad:{}, advertises:[1], next_cursor:"keep", headers:[1]};
  const clean = {statuses:keep, next_cursor:"keep", headers:[1]};
  const cases = [sample,clean,{...sample, error_code:100},{...sample,error:"auth"},{...sample,code:401},
    {...sample,ok:false},{...sample,ok:0},{statuses:{},ad:{}},{data:{statuses:ads}},null,[],42];
  const result = spawnSync("jq", ["-c", jq], {encoding:"utf8",input:cases.map(v => JSON.stringify(v)).join("\n")});
  if (result.error?.code === "ENOENT") return t.skip("Install jq for the native filter replay");
  assert.equal(result.status,0,result.stderr);
  const actual = result.stdout.trim().split("\n").map(s=>JSON.parse(s));
  assert.deepEqual(actual,[clean,...cases.slice(1)]);
});

test("Weibo Lite supports reordered parameters and refuses ambiguous operation names", () => {
  for (const host of ["weibointl.api.weibo.cn","weibointl.api.weibo.com"]) {
    for (const params of ["a=get_coopen_ads","lang=en&a=get_coopen_ads","x=1&a=get_coopen_ads&lang=en"]) {
      verifyOwner("https://" + host + "/portal.php?" + params,"supplement");
    }
  }
  verifyOwner(openApp,"supplement");
  verifyOwner(openApp+"&lang=en","supplement");
  for (const q of ["a=trends&a=get_coopen_ads","a=open_app&a=get_coopen_ads","a=get_coopen_ads&a=open_app",
    "lang=en&a=open_app","action=get_coopen_ads","next=a=get_coopen_ads","a=user_center&a=get_coopen_ads"]) {
    assert.equal(matches("https://weibointl.api.weibo.cn/portal.php?"+q).length,0,q);
  }
});
test("login, account, personal page, membership and neighboring paths are excluded", () => {
  for (const url of [
    "https://api.weibo.cn/2/account/login",
    "https://api.weibo.cn/2/profile/me",
    "https://api.weibo.cn/2/statuses/longtext_show_batch",
    "https://api.weibo.cn/2/!/client/light_skin",
    "https://weibointl.api.weibo.cn/portal.php?a=user_center",
    "https://weibointl.api.weibo.cn/portal.php?a=get_user_preference",
    "https://weibointl.api.weibo.cn/portal.php?a=trends",
    coopen + "_extra", preload + "/other",
    coopen.replace("weibo.cn", "weibo.cn.example.test"),
    "https://overseas.weico.cc/portal.php?a=get_coopen_ads"
  ]) {
    assert.equal(matches(url).length, 0, url);
    assert.equal(bodyRewrites.filter(entry => entry.regex.test(url)).length, 0, url);
    assert.equal(rewrites.filter(entry => entry.regex.test(url)).length, 0, url);
  }
});
test("main/feed switches and success-status guard", () => {
  assert.equal(matches(preload, {enabled:false}).length, 0);
  assert.equal(matches(preload, {status:500}).length, 0);
  assert.equal(matches(preload, {feed:false}).length, 1);
  assert.equal(matches(openApp, {feed:false}).length, 0);
  assert.equal(matches("https://api.weibo.cn/3/cardlist", {feed:false}).length, 0);
});
test("dedicated ad requests reject while normal APIs remain reachable", () => {
  for (const url of [
    "https://bootrealtime.uve.weibo.com/v10/ad/realtime",
    "https://mapi.weibo.cn/2/ad/preload",
    "https://api.weibo.com/2/ad/preload",
    "https://api.weibo.cn/2/ad/weibointl",
    "https://api.weibo.cn/10/ad/weibointl?lang=en"
  ]) {
    assert.equal(rewrites.filter(entry => entry.regex.test(url)).length, 1);
    assert.equal(matches(url).length, 0);
  }
});
test("author behavior: preload retains IDs and sets display counts and duration to zero", () => {
  const out = JSON.parse(run(preload, {code:200, ads:[{
    adid:"synthetic-ad", start_time:1, end_time:2, daily_display_cnt:4,
    total_display_cnt:4, display_duration:5, creatives:[{res_url:"https://example.test/ad.jpg"}]
  }], background_interval:20}));
  assert.equal(out.ads.length, 1);
  assert.equal(out.ads[0].adid, "synthetic-ad");
  for (const field of ["daily_display_cnt","total_display_cnt","display_duration"]) {
    assert.equal(out.ads[0][field], 0);
  }
  assert.equal(out.ads[0].start_time, 2681574400);
  assert.equal(out.ads[0].end_time, 2681660799);
  assert.equal(out.last_ad_show_interval, 86400);
  assert.equal(out.background_interval, 20);
});
test("author behavior: replace the entire ad configuration, retain the response envelope", () => {
  const out = JSON.parse(run(coopen, {retcode:0, info:"ok", data:{
    display_ad:1, ad_type:"synthetic-provider", pic_ad:[{id:"ad"}], uve_ad_scene:"synthetic-scene"
  }}));
  assert.deepEqual(out, {retcode:0, info:"ok", data:{display_ad:1}});
});
test("author behavior: open_app removes detail banner fields, not guessed feed flags", () => {
  const out = JSON.parse(run(openApp, {retcode:0, data:{
    close_ad_setting:{active:1}, detail_banner_ad:[{id:"ad"}],
    uve_feed_ad:1, new_ad_status_timeline:1, vip_info:{is_vip:0}, normal:"retain"
  }}));
  assert.deepEqual(out.data, {detail_banner_ad:[], uve_feed_ad:1,
    new_ad_status_timeline:1, vip_info:{is_vip:0}, normal:"retain"});
});
test("pinned script still supports old SDK fixtures, but the supplement never dispatches them", () => {
  const php = run("https://sdkapp.uve.weibo.com/interface/sdk/sdkad.php",
    JSON.stringify({ads:[{id:"synthetic",displaynum:3}], show_push_splash_ad:true})+"OK");
  assert.ok(php.endsWith("OK"));
  const phpJSON = JSON.parse(php.slice(0,-2));
  assert.equal(phpJSON.ads[0].displaynum,0);
  assert.equal(phpJSON.ads[0].allowdaydisplaynum,0);
  assert.equal(phpJSON.show_push_splash_ad,false);
  const lua = JSON.parse(run("https://wbapp.uve.weibo.com/wbapplua/wbpullad.lua",
    {cached_ad:{ads:[{id:"synthetic",show_count:3,duration:8}]}}));
  assert.equal(lua.cached_ad.ads[0].show_count,0);
  assert.equal(lua.cached_ad.ads[0].duration,0);
});
test("timeline filters structural ad markers while retaining ordinary post text", () => {
  const normal = {id:"normal",text:"讨论广告行业的普通微博"};
  const out = JSON.parse(run("https://api.weibo.cn/3/statuses/friends_timeline",
    {statuses:[normal,{id:"ad1",mblogtypename:"广告"},
      {id:"ad2",promotion:{type:"ad"}},{id:"ad3",page_info:{actionlog:{source:"ad"}}}],
      ad:{id:"banner"},advertises:[{id:"ad"}],since_id:"synthetic-cursor"}));
  assert.deepEqual(out.statuses,[normal]);
  assert.ok(!("ad" in out));
  assert.ok(!("advertises" in out));
  assert.equal(out.since_id,"synthetic-cursor");
});
test("card and container feeds use the author's ad filtering", () => {
  const normal = {id:"normal",text:"正常微博"};
  const cards = JSON.parse(run("https://api.weibo.cn/3/cardlist",
    {cards:[{card_type:9,mblog:normal},{card_type:9,mblog:{mblogtypename:"广告"}}]}));
  assert.deepEqual(cards.cards,[{card_type:9,mblog:normal}]);
  const feed = JSON.parse(run("https://api.weibo.cn/3/statuses/container_timeline",
    {items:[{category:"feed",data:normal},{category:"feed",data:{mblogtypename:"广告"}}]}));
  assert.deepEqual(feed.items,[{category:"feed",data:normal}]);
});
