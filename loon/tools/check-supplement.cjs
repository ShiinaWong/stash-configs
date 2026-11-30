#!/usr/bin/env node
/**
 * Shiina Loon supplement preflight check.
 * Usage: node loon/tools/check-supplement.cjs [--milk path/to/blockAds.plugin]
 * Only reports identical regex overlap with milk; partial regex intersections need manual review.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const rel = 'loon/shiina-adblock-supplement-v0.8.0.plugin'; // Historical, stable Loon subscription URL.
const plugin = fs.readFileSync(path.join(root, rel), 'utf8');
const config = fs.readFileSync(path.join(root, 'loon/mars/Loon_奶思家宽_2026.11.25-r6.template.conf'), 'utf8');
const errors = [];
const warnings = [];
const lines = plugin.split(/\r?\n/);
const meta = (key) => lines.find(line => line.startsWith(key))?.slice(key.length).trim();
const version = /^# 插件版本：v(\d+\.\d+\.\d+)$/m.exec(plugin)?.[1];
const descriptionVersion = /^#!desc\s*=\s*v(\d+\.\d+\.\d+)/m.exec(plugin)?.[1];
const date = meta('#!date = ');
const rawURL = meta('#!raw-url = ');
const expectedURL = 'https://raw.githubusercontent.com/ShiinaWong/stash-configs/main/' + rel;
if (!version) errors.push('Missing semantic version header');
if (version !== descriptionVersion) errors.push('Version header differs from #!desc');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) errors.push('Missing or invalid #!date');
if (rawURL !== expectedURL) errors.push('#!raw-url drift: ' + rawURL);
if (!config.includes(expectedURL + ',') || !/blockAds\.plugin,.*enabled=true/.test(config)) {
  errors.push('Current main template must include both Naisi and stable Shiina subscription');
}
const sections = new Map();
let current = 'header';
for (let i = 0; i < lines.length; i++) {
  const line = lines[i].trim();
  if (/^\[[A-Za-z]+\]$/.test(line)) { current = line; continue; }
  if (!line || line.startsWith('#')) continue;
  if (!sections.has(current)) sections.set(current, []);
  sections.get(current).push({text:line, number:i+1});
}
const args = new Set();
for (const line of sections.get('[Argument]') || []) {
  const m = /^([a-z][a-z0-9_]*)\s*=\s*switch,(?:true|false),/.exec(line.text);
  if (!m) errors.push('Invalid switch declaration at line ' + line.number);
  else if (args.has(m[1])) errors.push('Repeated argument: ' + m[1]);
  else args.add(m[1]);
}
for (const name of ['[Rule]', '[Rewrite]', '[Script]']) {
  const seen = new Map();
  for (const item of sections.get(name) || []) {
    if (seen.has(item.text)) errors.push('Duplicate ' + name + ': lines ' + seen.get(item.text) + '/' + item.number);
    else seen.set(item.text, item.number);
  }
}
for (const ref of plugin.matchAll(/\$\{([a-z][a-z0-9_]*)\}/g)) {
  if (!args.has(ref[1]) && !['url', 'request', 'response'].includes(ref[1])) {
    errors.push('Undefined argument  + ref[1] + ');
  }
}
if (!sections.has('[Mitm]') || !sections.has('[Script]')) errors.push('Missing script/MitM section');
if (!plugin.includes('hostname = ')) errors.push('No MitM hostname declaration');
if (process.argv.includes('--milk')) {
  const idx = process.argv.indexOf('--milk');
  const milkPath = process.argv[idx+1];
  if (!milkPath) errors.push('--milk requires a local file path');
  else {
    const milk = fs.readFileSync(milkPath, 'utf8');
    const regexps = text => new Set([...text.matchAll(/~= (\/(?:\\.|[^\/\r\n])+\/[a-z]*)/g)].map(m=>m[1]));
    const upstream = regexps(milk);
    const overlap = [...regexps(plugin)].filter(regex => upstream.has(regex));
    if (overlap.length) warnings.push(overlap.length + ' identical URL regex(es) also occur in upstream; check actions and order manually');
  }
}
console.log('Shiina v' + (version || '?') + ': ' + args.size + ' switches; ' +
  [...sections.entries()].map(([k,v]) => k + '=' + v.length).join(', '));
for (const warning of warnings) console.warn('WARN: ' + warning);
for (const error of errors) console.error('ERROR: ' + error);
if (errors.length) process.exitCode = 1;
else console.log('PASS: subscription, version, references, and duplicate checks');
