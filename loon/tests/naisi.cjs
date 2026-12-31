"use strict";

// Same upstream revision in every suite. MILK_PLUGIN is an offline copy of this blob.
const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {readFileSync} = require("node:fs");

const revision = "d9154b4564681bb5de175adf5b9b87dcb18362fe";
const blob = "4b59e6d2167118bbe307c61deda9d24d0eb6bf11";
const source = "https://raw.githubusercontent.com/fmz200/wool_scripts/" + revision + "/Loon/plugin/blockAds.plugin";

let cached;
function readNaisi() {
  return cached ??= loadNaisi();
}

async function loadNaisi() {
  let bytes;
  if (process.env.MILK_PLUGIN) bytes = readFileSync(process.env.MILK_PLUGIN);
  else {
    const response = await fetch(source, {signal: AbortSignal.timeout(15000)});
    assert.equal(response.status, 200, source);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  const id = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
  assert.equal(id, blob, "Use the pinned Naisi version for repeatable comparisons");
  return index(bytes.toString("utf8"));
}

// Compare URL and domain predicates only. Report every potential hit regardless of
// enabled flags or response status. No script in the upstream plugin is executed.
function index(text) {
  const urls = [], domains = [];
  let section;
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (!line || /^(#|;|\/\/)/.test(line)) continue;
    if (line.startsWith("[")) { section = line.toLowerCase(); continue; }
    const id = i + 1;
    if (section === "[rule]") {
      const [type, value, policy] = line.split(",").map(s => s.trim());
      if (["DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD"].includes(type)) {
        domains.push({id, type, value, policy});
      } else if (type === "URL-REGEX") {
        const re = line.slice(line.indexOf(",") + 1, line.lastIndexOf(",")).trim().replace(/^"|"$/g, "");
        urls.push({id, re: new RegExp(re)});
      }
      continue;
    }
    if (section !== "[rewrite]" && section !== "[script]") continue;
    const exact = line.match(/\$\{url\}\s*==\s*"([^"]+)"/);
    if (exact) { urls.push({id, section, exact: exact[1]}); continue; }
    const current = line.match(/\$\{url\}\s*~=\s*\/((?:\\.|[^\\])*?)\/([ims]*)(?=\s+(?:then|as|&&|\|\|))/);
    const legacy = line.match(/^(?:http-(?:request|response)\s+)?(\^\S+)\s+/);
    const pattern = current?.[1] ?? legacy?.[1];
    assert.ok(pattern, "Unrecognized URL guard at Naisi line " + id);
    // JS lacks ICU atomic groups. Non-capturing groups may overreport matches,
    // which is preferable to silently skipping the entire rule.
    const re = new RegExp(pattern.replaceAll("(?>", "(?:"), current?.[2] ?? (section === "[script]" ? "i" : ""));
    urls.push({id, section, re});
  }
  assert.equal(domains.length, 2882, "Index all simple domain rules in the pinned version");
  assert.equal(urls.length, 1671, "Index 17 URL rules, 1414 rewrites and 240 scripts");
  assert.equal(urls.filter(r => r.section === "[script]").length, 240);
  function domainHits(host) {
    return domains.filter(({type, value}) =>
      type === "DOMAIN" ? host === value :
      type === "DOMAIN-SUFFIX" ? host === value || host.endsWith("." + value) :
      host.includes(value));
  }
  function urlHits(url, section) {
    return urls.filter(x => (!section || section === x.section) &&
      (x.exact ? x.exact === url : x.re.test(url))).map(x => x.id);
  }
  const scriptHits = url => urlHits(url,"[script]");
  function assertSeparate(samples) {
    for (const u of samples) {
      assert.deepEqual(domainHits(new URL(u).hostname), [], u);
      assert.deepEqual(urlHits(u), [], u);
    }
  }
  return {domainHits, urlHits, scriptHits, assertSeparate};
}
module.exports = {readNaisi};
