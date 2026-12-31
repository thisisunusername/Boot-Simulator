#!/usr/bin/env node
/* =========================================================
   build.mjs — 把 index.html + css/style.css + 8 个 js + three 合成一个单文件
   输出：androidboot-single.html（可直接 file:// 双击打开）
   用法：node build.mjs
   ========================================================= */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* ---------------- 1. 读入源文件 ---------------- */
const html = read('index.split.html');
const css  = read('css/style.css');
const themeCss = read('css/theme.css');   // ✅ 新增

const JS_ORDER = [
  ['state.js',      'S',   './state.js'],
  ['terminal.js',   'T',   './terminal.js'],
  ['model.js',      'M',   './model.js'],
  ['screen.js',     'SCR', './screen.js'],
  ['faults.js',     'FLT',  './faults.js'],   // 故障系统（Hard 模式）
  ['hints.js',      'H',   './hints.js'],
  ['theme.js',      'THEME','./theme.js'],   // ✅ 新增，放 commands 前
  ['scores.js',     'SCORE','./scores.js'],  // 成绩存档（Cookie）
  ['commands.js',   'C',   './commands.js'],
  ['commands2.js',  'C2',  './commands2.js'],
  ['drag.js',       'DRAG','./drag.js'],
  ['gm.js',         'GM',  './gm.js'],
  ['main.js',       'MAIN','./main.js'],
];

/* ---------------- 2. three.js -> const THREE = (function(){...})() ---------------- */
function wrapThree(){
  let src = read('lib/three.module.js');
  const mi = src.lastIndexOf('export {');
  if (mi < 0) throw new Error('three.module.js: 找不到 export { ... } 块');
  const end = src.indexOf('};', mi);
  if (end < 0) throw new Error('three.module.js: export 块没有 }; 结尾');
  const exportBody = src.slice(mi + 'export {'.length, end);     // "A, B, C, ..."
  const names = exportBody.split(',').map(s => s.trim()).filter(Boolean);
  const body = src.slice(0, mi);                                // 去掉 export 块
  // 重命名：让 THREE 对象里能取到所有导出名
  return `/* ======== Three.js r160 (MIT) ======== */\n` +
    `const THREE = (function(){\n${body}\nreturn { ${names.join(', ')} };\n})();\n`;
}

/* ---------------- 3. 把每个 js 文件包成 IIFE，返回它的导出 ---------------- */
function wrapModule(file, ns){
  let src = read('js/' + file);

  /* 3.1 收集 export 名 */
  const exportNames = new Set();
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_$]+)/gm)){
    exportNames.add(m[1]);
  }
  for (const m of src.matchAll(/^export\s*\{([^}]+)\}/gm)){
    for (const part of m[1].split(',')){
      const t = part.trim();
      if (!t) continue;
      const as = t.split(/\s+as\s+/);
      exportNames.add((as[1] || as[0]).trim());
    }
  }

  /* 3.2 去掉 import 语句（后面统一用命名空间对象访问） */
  const imports = [];
  src = src.replace(/^import\s+(?:(\*)\s+as\s+([A-Za-z0-9_$]+)|(\{[^}]*\}))\s+from\s+'([^']+)'\s*;?\s*$/gm,
    (full, star, nsName, named, from) => {
      imports.push({ star: !!star, nsName, named, from });
      return `/* import from ${from} → 用命名空间对象访问 */`;
    });

  /* 3.3 去掉 export 关键字 */
  src = src.replace(/^export\s+/gm, '');

  /* 3.4 生成 import 解构代码 + IIFE 参数注入
     目标：`import * as S from './state.js'` → 通过 IIFE 参数传进来，
           `import { a, b as c } from './x.js'` → IIFE 内解构。 */
  const fromMap = {
  './state.js': 'S',
  './terminal.js': 'T',
  './screen.js': 'SCR',
  './commands.js': 'C',
  './commands2.js': 'C2',
  './hints.js': 'H',
  './model.js': 'M',
  '../lib/three.module.js': 'THREE',
  './theme.js': 'THEME',        // ✅ 新增
  './scores.js': 'SCORE',
  './faults.js': 'FLT',
  './drag.js': 'DRAG',
  './gm.js': 'GM',
};

  /* 需要作为 IIFE 参数的命名空间（star import 用它的别名） */
  const params = [];       // 形参名
  const args   = [];       // 实参名

  let importCode = '';
  for (const im of imports){
    const target = fromMap[im.from];
    if (!target) throw new Error(`${file}: 未知 import 来源 ${im.from}`);

    if (im.star){
      // import * as X from './x.js'  → 参数 X = <target>
      const alias = im.nsName || target;
      params.push(alias);
      args.push(target);
    } else if (im.named){
      // import { a, b as c } from './x.js'  → 参数 __depN = target，再解构
      const p = '__dep' + params.length;
      params.push(p);
      args.push(target);
      const parts = im.named.replace(/[{}]/g,'').split(',').map(s=>s.trim()).filter(Boolean).map(s=>{
        const mm = s.split(/\s+as\s+/);
        return mm.length === 2 ? `${mm[0]}: ${mm[1]}` : `${s}`;
      });
      importCode += `const { ${parts.join(', ')} } = ${p};\n`;
    }
  }

  /* 3.5 组装 */
  const ret = exportNames.size
    ? `\nreturn { ${[...exportNames].join(', ')} };\n`
    : '';

  return `/* ======== ${file} ======== */\n` +
    `const ${ns} = (function(${params.join(', ')}){\n${importCode}\n${src}\n${ret}\n})(${args.join(', ')});\n`;
}

/* ---------------- 4. 依次拼接 ---------------- */
const parts = [];
parts.push(wrapThree());

// 注意顺序：model 依赖 state(POWER_PARTS) + THREE；screen 依赖 model；
// commands 依赖 state/terminal/screen；commands2 依赖 state/terminal/screen/commands；
// main 依赖全部
for (const [file, ns] of JS_ORDER){
  parts.push(wrapModule(file, ns));
}

const appJs = parts.join('\n');

/* ---------------- 5. 生成单文件 HTML ----------------
   ⚠ 一定要用「函数式替换」而不是字符串替换：
     String.replace 的字符串参数里 `$'` `${...}` 等会被当成替换模式解释，
     three.js 源码里有大量 `$'`、`$&` 这种片段，会被吃掉。 */
let out = html;

// 5.1 内联 CSS：删掉所有 stylesheet link，统一插一个 <style>
out = out.replace(/<link[^>]*rel=["']stylesheet["'][^>]*>/gi, '');
out = out.replace(/<\/head>/i, () =>
  `<style>\n${css}\n${themeCss}\n</style>\n</head>`);
  
// 5.2 把 <script type="module" src="js/main.js"></script> 换成内联大 script
out = out.replace(/<script\s+type="module"\s+src="js\/main\.js"\s*><\/script>/i, () =>
  `<script type="module">\n${appJs}\n</script>`);

// 5.3 标题加个标记
out = out.replace('<title>', () => '<title>[单文件] ');

const OUT_NAME = 'androidboot-single.html';
fs.writeFileSync(path.join(ROOT, OUT_NAME), out, 'utf8');

/* ---------------- 6. 报告 ---------------- */
const sz = fs.statSync(path.join(ROOT, OUT_NAME)).size;
console.log(`✔ ${OUT_NAME}  (${(sz/1024).toFixed(0)} KB)`);
console.log(`  · three.js r160 内联`);
console.log(`  · css + ${JS_ORDER.length} 个 js 全部内联`);
console.log(`  · 可直接 file:// 双击打开（无需 HTTP 服务）`);

/* ---------------- 7. 自检 ---------------- */
const checks = [
  ['<link rel="stylesheet"', '残留外链 CSS'],
  ['src="js/main.js"', '残留外链 JS'],
  ['import * as ', '残留 import * as'],
  ['export ' , '残留 export '],
  ['css/theme.css', '残留 theme.css 外链'],   // ✅ 新增
];
let bad = 0;
for (const [needle, label] of checks){
  // 注意 three.js 源码里可能有 "export " 字样作注释或字符串，只看 <script> 里的顶层
  if (needle === 'export '){
    const body = out.slice(out.indexOf('<script type="module">'));
    if (/^\s*export\s/m.test(body)){ console.log('⚠ ' + label); bad++; }
  } else if (out.includes(needle)){
    // import * as 也会出现在注释里，这里检查前面是否被注释掉
    if (needle === 'import * as ' && !/\n\s*import\s+\*\s+as\s/.test(out)){
      // 忽略
    } else {
      console.log('⚠ ' + label); bad++;
    }
  }
}
console.log(bad ? `自检有 ${bad} 项需注意` : '✔ 自检通过：没有残留的外部引用');