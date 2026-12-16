const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const fromAdmin = (pkg) => require(require.resolve(pkg, { paths: [path.join(root, 'admin_panel')] }));
const postcss = fromAdmin('postcss');
const ts = fromAdmin('typescript');
const selected = /^(?:color|background(?:-color|-image)?|font-(?:family|size|weight|style)|(?:line-height|letter-spacing|text-transform|text-decoration(?:-[a-z]+)?|text-underline-offset)|border(?:-[a-z]+)*(?:-radius|-color|-width)?|(?:text|box)-shadow|filter|backdrop-filter|outline(?:-[a-z]+)?|opacity|fill|stroke(?:-width)?|(?:animation|transition)(?:-[a-z]+)?|transform)$/;
const structural = /^(?:none|auto|inherit|initial|unset|transparent|currentcolor|normal|solid|dashed|collapse|separate|border-box|content-box|revert|0(?:px)?|1)$/i;
const cssValue = /^[a-z\d\s#.,%+_()*:'"\/\-]+$/i;
const excluded = /(?:\b(?:url|image-set|attr|env|var)\s*\(|\/\*|\*\/)/i;
const classCandidate = /(?:[^\s"'\x60\[\]]|\[(?:[^\[\]]|\[[^\]]*\])*\])+/gu;
const length = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|vh|vw|%|ch)$/i;
const fallbackColor = /var\(\s*(--[\w-]+)\s*,\s*(#[\da-f]{3,8}|(?:rgba?|hsla?|oklch|oklab)\([^()]+\))\s*\)/gi;
const color = /^(?:#[\da-f]{3,8}|(?:rgba?|hsla?|oklch|oklab)\(.+\))$/i;
const colorUtility = /^(?:bg|text|border(?:-[xytrblse])?|ring(?:-offset)?|outline|fill|stroke|from|via|to|decoration|accent|caret|placeholder|divide)-(.+)$/;
const semanticColor = /^(?:transparent|black|white|foreground|background|input|ring|border|(?:card|popover|primary|secondary|muted|accent|destructive|sidebar)(?:-foreground|-primary|-primary-foreground|-accent|-accent-foreground|-border|-ring)?|chart-[1-5]|logo-[\w-]+|(?:gold|sand)-\d+|(?:bg|text|brand|border)-[\w-]+)$/;
const scaledLength = /^(?:[wh]|size|min-[wh]|max-[wh]|basis|gap(?:-[xy])?|[pm][xytrblse]?|top|right|bottom|left|inset(?:-[xy])?|blur|backdrop-blur|translate-[xy])$/;
const supportedClasses = /^(?:text|bg|font|tracking|leading|border(?:-[trblxy])?|rounded(?:-[\w-]+)?|shadow|drop-shadow|fill|stroke|outline|ring|opacity|duration|delay|ease|animate|from|via|to)$/;
const jsxUnitless = new Set(['opacity', 'line-height', 'font-weight', 'stroke-width']);
const jsxStyleLength = new Set(['font-size', 'letter-spacing', 'border-radius', 'border-width', 'outline-width']);
const assetFile = /\/lib\/og\/|\/(?:generated|__tests__)\/|\.(?:test|spec)\./;
const check = process.argv.includes('--check');

function verbatimValue(value) {
  return !structural.test(value) && cssValue.test(value) && !excluded.test(value) && !value.includes('\\');
}

function cssProperty(name) {
  return name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
}

function transformApp(app) {
  const catalog = path.join(root, 'backend/src/common/panel-theme', app + '-style-values.json');
  const entries = fs.existsSync(catalog) ? JSON.parse(fs.readFileSync(catalog, 'utf8')) : {};
  const scope = app === 'admin_panel' ? 'panel' : 'web';
  const prefix = '--' + scope + '-appearance-';
  const tailwind = fs.readFileSync(require.resolve('tailwindcss/theme.css', { paths: [path.join(root, app)] }), 'utf8');
  const palette = [...tailwind.matchAll(/^  --color-((?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+|black|white): (.+);$/gm)];
  for (const [, key, value] of palette) entries['color-' + key] = value;
  let changes = 0;
  let sourcesChanged = 0;
  const token = (property, value) => {
    const key = property + '-' + crypto.createHash('sha256').update(value).digest('hex').slice(0, 9);
    if (Object.hasOwn(entries, key) && entries[key] !== value) throw Error('CSS token collision: ' + key);
    entries[key] = value;
    changes++;
    return 'var(' + prefix + key + ')';
  };

  function classValue(raw) {
    const opacity = /^(.+)\/(\d{1,3})(!?)$/.exec(raw);
    if (opacity) {
      const baseUtility = opacity[1].split(/:(?![^\[]*\])/).at(-1).replace(/^[!*]+/, '');
      const paletteName = colorUtility.exec(baseUtility)?.[1];
      const amount = Number(opacity[2]);
      if (paletteName && amount <= 100 && (semanticColor.test(paletteName) || Object.hasOwn(entries, 'color-' + paletteName))) {
        return opacity[1] + '/[' + token('color-opacity', amount + '%') + ']' + opacity[3];
      }
    }
    const named = /^(.*?)(duration|delay|opacity|rounded|border|ring|outline|stroke)-(\d+)(!?)$/.exec(raw);
    if (named && (!named[1] || /[:!]$/.test(named[1]))) {
      const [, variant, utility, amount, suffix] = named;
      if (!['rounded', 'ring', 'outline'].includes(utility) || Number(amount) > 0) {
        if (utility !== 'rounded') {
          const value = utility === 'opacity' ? (Number(amount) / 100).toString()
            : /^(duration|delay)$/.test(utility) ? amount + 'ms' : amount + 'px';
          const hint = /^(border|ring|outline|stroke)$/.test(utility) ? 'length:' : '';
          return variant + utility + '-[' + hint + token(utility, value) + ']' + suffix;
        }
      }
    }
    const match = /^(.*?)([\w-]+)-\[(.+)\]((?:\/[^!]+)?!?)$/.exec(raw);
    if (!match) return raw;
    const [full, variant, utility, original, suffix] = match;
    if ((variant && !/[:!]$/.test(variant)) || (!supportedClasses.test(utility) && !scaledLength.test(utility))) return full;
    const hint = /^(color|length|family-name|number):/.exec(original)?.[0] ?? '';
    const value = original.slice(hint.length).replaceAll('_', ' ');
    if (!verbatimValue(value) || (scaledLength.test(utility) && !length.test(value))) return raw;
    let type = hint;
    if (!type && utility === 'text') type = length.test(value) || /^clamp\([\d., %wvhrem-]+\)$/.test(value) ? 'length:' : color.test(value) ? 'color:' : '';
    if (!type && utility === 'font') type = /^\d+$/.test(value) ? 'number:' : 'family-name:';
    if (!type && /^(?:bg|border|ring|outline|stroke|fill|from|via|to)/.test(utility)) {
      type = color.test(value) ? 'color:' : length.test(value) && /^(?:border|ring|outline|stroke)/.test(utility) ? 'length:' : '';
    }
    if (!type && /^(?:text|bg|border|ring|outline|stroke|fill|from|via|to)/.test(utility)) return raw;
    const normalized = /^(?:duration|delay)$/.test(utility) && /^\d+$/.test(value) ? value + 'ms' : value;
    if (/^(?:duration|delay)$/.test(utility) && !/^\d+(?:\.\d+)?m?s$/.test(normalized)) return raw;
    return variant + utility + '-[' + type + token(utility, normalized) + ']' + suffix;
  }

  function stringClasses(raw) {
    if (raw.includes('<') || raw.includes('://')) return raw;
    return raw.replace(classCandidate, classValue);
  }

  function transformTs(file, input) {
    const tree = ts.createSourceFile(file, input, ts.ScriptTarget.Latest, true);
    const edits = [];
    const edit = (node, value) => edits.push({ start: node.getStart(tree), end: node.end, value });
    function styleObject(node) {
      for (const child of node.properties) {
        if (!ts.isPropertyAssignment(child)) continue;
        const property = cssProperty(child.name.getText(tree).replace(/^['"]|['"]$/g, ''));
        if (!selected.test(property)) continue;
        const init = child.initializer;
        if (ts.isStringLiteral(init) && verbatimValue(init.text)) edit(init, JSON.stringify(token(property, init.text)));
        if (ts.isNumericLiteral(init) && jsxStyleLength.has(property) && Number(init.text) !== 0) edit(init, JSON.stringify(token(property, init.text + 'px')));
        if (ts.isNumericLiteral(init) && jsxUnitless.has(property)) edit(init, JSON.stringify(token(property, init.text)));
      }
    }

    function visit(node) {
      if (ts.isJsxAttribute(node) && node.initializer) {
        const name = node.name.getText(tree);
        const init = node.initializer;
        if (name === 'style' && ts.isJsxExpression(init) && init.expression && ts.isObjectLiteralExpression(init.expression)) {
          styleObject(init.expression);
          return;
        }
        const property = cssProperty(name);
        if (/^(?:fill|stroke|stopColor)$/.test(name)) {
          if (ts.isStringLiteral(init) && color.test(init.text)) {
            edit(init, JSON.stringify(token(property, init.text)));
            return;
          }
          if (ts.isJsxExpression(init) && init.expression && ts.isConditionalExpression(init.expression)) {
            for (const value of [init.expression.whenTrue, init.expression.whenFalse]) {
              if (ts.isStringLiteral(value) && color.test(value.text)) edit(value, JSON.stringify(token(property, value.text)));
            }
            return;
          }
        }
        const element = node.parent.parent.tagName?.getText(tree);
        if (/^(?:text|tspan|path|rect|line|circle|ellipse|polygon|polyline)$/.test(element ?? '') && /^(?:fontSize|strokeWidth)$/.test(name)) {
          const number = ts.isJsxExpression(init) ? init.expression : init;
          if (number && (ts.isNumericLiteral(number) || ts.isStringLiteral(number)) && /^\d+(?:\.\d+)?$/.test(number.text)) {
            edit(init, JSON.stringify(token(property, number.text + 'px')));
            return;
          }
        }
      }
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
        const raw = node.getText(tree);
        const output = stringClasses(raw);
        if (output !== raw) edit(node, output);
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
    for (const item of edits.sort((a, b) => b.start - a.start)) input = input.slice(0, item.start) + item.value + input.slice(item.end);
    return input;
  }

  function transformCss(file, input) {
    if (/\/(?:app\/globals|styles\/panel-theme|styles\/presets\/[^/]+)\.css$/.test(file)) return input;
    const css = postcss.parse(input, { from: file });
    css.walkDecls((decl) => {
      decl.value = decl.value.replace(fallbackColor, (_, variable, value) => 'var(' + variable + ', ' + token('color', value) + ')');
      // Bundlers scope animation names inside CSS modules. Store their durations separately.
      if (file.endsWith('.module.css') && decl.prop === 'animation') {
        decl.value = decl.value.replace(/(?<![\w.-])(?:\d+(?:\.\d+)?|\.\d+)m?s\b/g, (value) => token('animation-duration', value));
      } else if (selected.test(decl.prop) && verbatimValue(decl.value)) {
        decl.value = token(decl.prop, decl.value);
      }
    });
    return css.toString();
  }

  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', app + '/src/'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  if (app === 'frontend') files.push(...['22menu.css', 'style.css'].map((file) => 'frontend/public/assets/css/' + file));
  for (const file of [...new Set(files)].sort()) {
    if (assetFile.test(file) || !/\.(?:tsx?|jsx?|css)$/.test(file)) continue;
    const source = path.join(root, file);
    if (!fs.existsSync(source)) continue;
    const input = fs.readFileSync(source, 'utf8');
    const output = file.endsWith('.css') ? transformCss(file, input) : transformTs(file, input);
    if (input !== output) {
      sourcesChanged++;
      if (!check) fs.writeFileSync(source, output);
    }
  }

  for (const old of ['animation-b473182f9','animation-dfcd2738b']) delete entries[old];
  const sorted = Object.entries(entries).sort(([a], [b]) => a.localeCompare(b, 'en'));
  const registry = JSON.stringify(Object.fromEntries(sorted), null, 2) + '\n';
  const cssPath = path.join(root, app, 'src/styles/theme-style-values.css');
  const stylesheet = '/* Generated by scripts/theme/migrate-style-values.cjs. */\n:root {\n' +
    sorted.map(([key, value]) => '  ' + prefix + key + ': ' + value + ';').join('\n') + '\n}\n' +
    '@theme inline {\n' + palette.map(([, key]) => '  --color-' + key + ': var(' + prefix + 'color-' + key + ');').join('\n') + '\n}\n';
  if (!check) {
    fs.writeFileSync(catalog, registry);
    fs.writeFileSync(cssPath, stylesheet);
  } else if (!fs.existsSync(cssPath) || fs.readFileSync(catalog, 'utf8') !== registry || fs.readFileSync(cssPath, 'utf8') !== stylesheet || changes) {
    process.exitCode = 1;
  }
  console.log(app + ' ' + changes + ' values across ' + sourcesChanged + ' files; ' + sorted.length + ' registered values');
}

transformApp('admin_panel');
transformApp('frontend');
