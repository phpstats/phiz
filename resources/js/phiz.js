/*
 * phiz: renders [data-phiz] elements with vega-embed, and re-renders when their spec changes (Livewire morphs).
 * A [data-phiz-deferred] element fetches its spec from its [data-phiz-spec] link when it nears the viewport, then
 * renders like any other.
 *
 * The page is dark when <html> has the class dark, or, with the theme: 'auto' option, when the system prefers dark.
 * A dark page gets each spec's dark variant (usermeta.phiz.dark) merged over its config, literal grey, black, and white
 * mark colors mixed from the page's background toward its text color, sequential schemes trimmed of their darkest end, faint points lifted, and dark
 * tooltips. Charts redraw when the page switches.
 *
 * A faceted chart, alone or inside vconcat, hconcat, or concat, fits its container's width: its panels share the width
 * evenly, and the chart redraws 250 ms after the width stops changing. The fit: false option turns this off.
 *
 * The literal-grey rule and the facet fit are ports of framework-embed's js/src/chart-colors.js (commit 9ceb5f5, with
 * pageBackground() and parseColor() from js/src/browser.js) and js/src/chart-fit.js (commit 849905d), so phiz and framework-embed draw the same chart the same way. Change them
 * together.
 */
(function () {
  if (window.Phiz) return;
  var views = new WeakMap();
  var dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function parse(json, fallback) {
    if (!json) return fallback;
    try { return JSON.parse(json); } catch (e) { console.error('phiz: invalid JSON', e); return fallback; }
  }

  function pageDark(options) {
    return document.documentElement.classList.contains('dark') || (options.theme === 'auto' && !!dark && dark.matches);
  }

  // Merges objects recursively; arrays and scalars in the override replace the base's.
  function merge(base, override) {
    var out = {};
    Object.keys(base || {}).forEach(function (k) { out[k] = base[k]; });
    Object.keys(override).forEach(function (k) {
      var b = out[k], o = override[k];
      out[k] = o && typeof o === 'object' && !Array.isArray(o) && b && typeof b === 'object' && !Array.isArray(b) ? merge(b, o) : o;
    });
    return out;
  }

  // Sequential schemes whose darkest colors sink into a dark page: those that start dark, and those that end dark.
  var startsDark = ['viridis', 'magma', 'inferno', 'plasma', 'cividis', 'turbo'];
  var endsDark = ['blues', 'greens', 'greys', 'oranges', 'purples', 'reds', 'bluegreen', 'bluepurple', 'greenblue', 'orangered',
    'purpleblue', 'purplebluegreen', 'purplered', 'redpurple', 'yellowgreen', 'yellowgreenblue', 'yelloworangebrown', 'yelloworangered'];

  // Adapts a spec for a dark page: trims the dark end of sequential schemes, and lifts faint points.
  function darken(node) {
    if (Array.isArray(node)) { node.forEach(darken); return; }
    if (!node || typeof node !== 'object') return;
    var scheme = node.scheme;
    var name = typeof scheme === 'string' ? scheme : (scheme && typeof scheme === 'object' && !scheme.extent ? scheme.name : null);
    if (typeof name === 'string') {
      var lower = name.toLowerCase();
      if (startsDark.indexOf(lower) >= 0) node.scheme = { name: name, extent: [0.15, 1] };
      else if (endsDark.indexOf(lower) >= 0) node.scheme = { name: name, extent: [0, 0.75] };
    }
    if ((node.type === 'point' || node.type === 'circle' || node.type === 'square') && typeof node.opacity === 'number' && node.opacity < 0.7) {
      node.opacity = Math.min(1, node.opacity + 0.25);
    }
    Object.keys(node).forEach(function (k) { if (k !== 'data' && k !== 'datasets') darken(node[k]); });
  }

  // ---- Literal greys on a dark page (framework-embed js/src/chart-colors.js) ----
  // A literal grey of level v (red = green = blue = v) keeps its light-page contrast: it becomes the opaque mix
  // B + (F - B) x (1 - v/255) of the page background B and the text color F, with its own alpha. grey90 is the
  // background plus 10% of the text color, black is the text color, and white is the background, so pie separators
  // stay gaps and white labels stay readable. Without a known background, a grey becomes the text color at alpha
  // (1 - v/255) times its own alpha. Colors with any hue, scale ranges, and schemes encode data and are left alone.
  var NAMED_GREYS = { black: 0, dimgray: 105, dimgrey: 105, gray: 128, grey: 128, darkgray: 169, darkgrey: 169, silver: 192,
    lightgray: 211, lightgrey: 211, gainsboro: 220, whitesmoke: 245, white: 255 };
  var MARK_TYPES = ['mark', 'arc', 'area', 'bar', 'circle', 'geoshape', 'image', 'line', 'point', 'rect', 'rule', 'square',
    'text', 'tick', 'trail', 'boxplot', 'errorband', 'errorbar'];
  var COLOR_PROPERTIES = ['color', 'fill', 'stroke'];
  // Parts of a spec that hold data, settings, or selections rather than marks.
  var SKIP = ['data', 'datasets', 'config', 'usermeta', 'params', 'transform', 'projection', 'resolve'];

  function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

  function channel(text, max) {
    var number = parseFloat(text);
    if (!isFinite(number)) return null;
    return /%$/.test(text.trim()) ? (number / 100) * max : number;
  }

  function alphaOf(text) {
    if (text === undefined) return 1;
    var alpha = channel(text, 1);
    return alpha === null ? null : Math.min(1, Math.max(0, alpha));
  }

  // {level, alpha} for a CSS color whose red, green, and blue are equal, or null.
  function greyLevel(value) {
    if (typeof value !== 'string') return null;
    var text = value.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(NAMED_GREYS, text)) return { level: NAMED_GREYS[text], alpha: 1 };
    var hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.exec(text);
    if (hex) {
      var digits = hex[1].length <= 4 ? hex[1].split('').map(function (d) { return d + d; }) : hex[1].match(/../g);
      var c = digits.map(function (pair) { return parseInt(pair, 16); });
      return c[0] === c[1] && c[1] === c[2] ? { level: c[0], alpha: c[3] === undefined ? 1 : c[3] / 255 } : null;
    }
    var fn = /^(rgba?|hsla?)\(\s*([^,\s/]+)[\s,]+([^,\s/]+)[\s,]+([^,\s/]+)(?:\s*[,/]\s*([^,\s/)]+))?\s*\)$/.exec(text);
    if (!fn) return null;
    var alpha = alphaOf(fn[5]);
    if (alpha === null) return null;
    if (fn[1].indexOf('rgb') === 0) {
      var r = channel(fn[2], 255), g = channel(fn[3], 255), b = channel(fn[4], 255);
      return r !== null && r === g && g === b ? { level: Math.min(255, Math.max(0, r)), alpha: alpha } : null;
    }
    var saturation = channel(fn[3], 100), lightness = channel(fn[4], 100);
    return saturation === 0 && lightness !== null ? { level: Math.min(255, Math.max(0, (lightness / 100) * 255)), alpha: alpha } : null;
  }

  function rgbaOf(foreground) {
    if (Array.isArray(foreground)) return [foreground[0], foreground[1], foreground[2], foreground[3] === undefined || foreground[3] === null ? 1 : foreground[3]];
    var text = String(foreground === undefined || foreground === null ? '' : foreground).trim();
    var rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(text);
    if (rgb) { var a = alphaOf(rgb[4]); return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), a === null ? 1 : a]; }
    var hex = /^#([\da-f]{6})$/i.exec(text);
    if (hex) return hex[1].match(/../g).map(function (pair) { return parseInt(pair, 16); }).concat([1]);
    return null;
  }

  function round3(n) { return Math.round(n * 1000) / 1000; }

  // The color a literal grey becomes on a dark page whose text is foreground and whose background is background, or
  // the value unchanged. With a background, the result is opaque but for the grey's own alpha; a foreground with alpha
  // is first laid over the background. Without one (null, unreadable, or transparent), the grey becomes the
  // foreground at the opacity that keeps its contrast.
  function darkGrey(value, foreground, background) {
    var grey = greyLevel(value), fg = rgbaOf(foreground);
    if (grey === null || fg === null) return value;
    var share = 1 - grey.level / 255;
    var bg = background === null || background === undefined ? null : rgbaOf(background);
    if (bg === null || bg[3] === 0) return 'rgba(' + fg[0] + ', ' + fg[1] + ', ' + fg[2] + ', ' + round3(share * grey.alpha * fg[3]) + ')';
    var mixed = [0, 1, 2].map(function (i) {
      var text = bg[i] + (fg[i] - bg[i]) * fg[3];
      return Math.round(bg[i] + (text - bg[i]) * share);
    });
    return 'rgba(' + mixed[0] + ', ' + mixed[1] + ', ' + mixed[2] + ', ' + round3(grey.alpha) + ')';
  }

  // Maps color, fill, and stroke on a mark definition or config block, and on the parts of composite marks.
  function mapProperties(node, colors) {
    if (!isObject(node)) return;
    Object.keys(node).forEach(function (key) {
      var item = node[key];
      if (COLOR_PROPERTIES.indexOf(key) >= 0 && typeof item === 'string') node[key] = darkGrey(item, colors.foreground, colors.background);
      else if (isObject(item) && key !== 'tooltip') mapProperties(item, colors);
    });
  }

  // Maps the value of color, fill, and stroke channels, and of their conditions.
  function mapEncoding(encoding, colors) {
    if (!encoding || typeof encoding !== 'object') return;
    COLOR_PROPERTIES.forEach(function (name) {
      var definition = encoding[name];
      if (!definition || typeof definition !== 'object') return;
      if (typeof definition.value === 'string') definition.value = darkGrey(definition.value, colors.foreground, colors.background);
      [].concat(definition.condition).forEach(function (condition) {
        if (condition && typeof condition === 'object' && typeof condition.value === 'string') condition.value = darkGrey(condition.value, colors.foreground, colors.background);
      });
    });
  }

  function mapView(node, colors, depth) {
    if (depth > 64 || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(function (item) { mapView(item, colors, depth + 1); }); return; }
    Object.keys(node).forEach(function (key) {
      if (SKIP.indexOf(key) >= 0) return;
      if (key === 'mark') mapProperties(node[key], colors);
      else if (key === 'encoding') mapEncoding(node[key], colors);
      else mapView(node[key], colors, depth + 1);
    });
  }

  // A copy of a Vega-Lite spec for a dark page, with literal greys in marks, value encodings, and, unless
  // options.config is false, the config's mark defaults and named styles mixed from options.background (the page's
  // background, when known) toward the foreground color.
  function darkLiteralColors(spec, foreground, options) {
    if (!isObject(spec) || rgbaOf(foreground) === null) return spec;
    var colors = { foreground: foreground, background: options && options.background !== undefined ? options.background : null };
    var copy = JSON.parse(JSON.stringify(spec));
    mapView(copy, colors, 0);
    if (!(options && options.config === false) && isObject(copy.config)) {
      MARK_TYPES.forEach(function (type) { mapProperties(copy.config[type], colors); });
      var styles = copy.config.style || {};
      Object.keys(styles).forEach(function (name) { mapProperties(styles[name], colors); });
    }
    return copy;
  }

  // [r, g, b, alpha] for a computed CSS color, or null (framework-embed js/src/browser.js parseColor).
  function parseColor(value) {
    if (typeof value !== 'string' || value === '') return null;
    var rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(value.trim());
    if (rgb) {
      var alpha = rgb[4] === undefined ? 1 : /%$/.test(rgb[4]) ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
      return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alpha];
    }
    if (value.trim() === 'transparent') return [0, 0, 0, 0];
    // Other syntaxes (color(), oklch(), color-mix()) resolve through a 1x1 canvas.
    try {
      var canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      var context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return null;
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      var d = context.getImageData(0, 0, 1, 1).data;
      // getImageData returns un-premultiplied channels.
      return d[3] === 0 ? [0, 0, 0, 0] : [d[0], d[1], d[2], Math.round((d[3] / 255) * 1000) / 1000];
    } catch (e) {
      return null;
    }
  }

  // The nearest background behind an element that is at least half opaque, as [r, g, b, alpha], or null
  // (framework-embed js/src/browser.js pageBackground).
  function pageBackground(element) {
    for (var node = element; node && node.nodeType === 1; node = node.parentElement) {
      var style = typeof getComputedStyle === 'function' ? getComputedStyle(node) : null;
      var color = parseColor(style ? style.backgroundColor : null);
      if (color && color[3] >= 0.5) return color;
    }
    return null;
  }

  // ---- Facets that fit their container (framework-embed js/src/chart-fit.js) ----
  // Vega-Lite gives a facet's panels a fixed width, since width: "container" does not apply to them. The panel width
  // comes from the container's width instead; the chart is drawn, measured, and corrected.
  var FIT = {
    // Room for the y axis, its title, and Vega's padding, until the first drawing measures it.
    overhead: 70,
    // Vega-Lite's default space between facet panels.
    spacing: 20,
    // A wrapped facet drops columns, keeping its order, rather than draw panels narrower than this.
    minPanel: 120,
    // Panel height to width: about square, as ggplot draws three panels in a 10 by 3.5 inch figure.
    aspect: 0.9,
    // Panel heights. The maximum is Vega-Lite's default height, so a wide figure draws no taller than before.
    minHeight: 140,
    maxHeight: 300,
    // Smallest panel width a correction may set.
    floor: 40,
    // Redraw this many milliseconds after the container's width stops changing.
    delay: 250
  };
  var CONCAT = ['vconcat', 'hconcat', 'concat'];

  function assign(target) {
    for (var i = 1; i < arguments.length; i++) {
      var source = arguments[i] || {};
      Object.keys(source).forEach(function (k) { target[k] = source[k]; });
    }
    return target;
  }

  function sizable(value) { return value === undefined || value === 'container'; }

  function fieldOf(def) {
    return isObject(def) && typeof def.field === 'string' && !/[.[\]\\]/.test(def.field) ? def.field : null;
  }

  // Inline rows for a view: its own data, or the nearest enclosing view's. Null when they can't be read here.
  function rowsOf(data, datasets) {
    if (!isObject(data)) return null;
    if (Array.isArray(data.values)) return data.values;
    if (typeof data.name === 'string' && datasets && Array.isArray(datasets[data.name])) return datasets[data.name];
    return null;
  }

  function distinct(rows, field) {
    if (!rows || !field) return null;
    var seen = {}, size = 0;
    rows.forEach(function (row) {
      if (isObject(row) && row[field] !== undefined && row[field] !== null) {
        var key = '\u0000' + String(row[field]);
        if (!seen[key]) { seen[key] = true; size += 1; }
      }
    });
    return size || null;
  }

  // The facet a chart can fit: {view, panel, wrap, columns, count, spacing, encoded}, or null. view holds the facet;
  // panel is the object whose width and height are the panels'. Only a chart with exactly one facet, at the top or
  // inside concat wrappers, fits. Repeat views, Vega specifications, and panels with a set width keep their sizes.
  function facetLayout(spec) {
    if (!isObject(spec)) return null;
    var schema = typeof spec.$schema === 'string' ? spec.$schema : '';
    if (schema.indexOf('/vega/') >= 0) return null;
    var found = [], blocked = false;
    function visit(node, data, filtered) {
      if (!isObject(node) || blocked) return;
      if ('repeat' in node) { blocked = true; return; }
      // A view with its own data starts afresh; a transform may drop or add facet values.
      var own = node.data !== undefined;
      var rows = own ? rowsOf(node.data, spec.datasets) : data;
      var changed = (own ? false : filtered) || (Array.isArray(node.transform) && node.transform.length > 0);
      CONCAT.forEach(function (key) { if (Array.isArray(node[key])) node[key].forEach(function (child) { visit(child, rows, changed); }); });
      if (isObject(node.facet) && isObject(node.spec)) {
        found.push({ view: node, panel: node.spec, def: node.facet, columns: node.columns, rows: rows, filtered: changed });
        return;
      }
      var encoding = isObject(node.encoding) ? node.encoding : {};
      if ((encoding.facet || encoding.column || encoding.row) && ('mark' in node || 'layer' in node)) {
        var def = encoding.facet || assign({}, encoding.row ? { row: encoding.row } : {}, encoding.column ? { column: encoding.column } : {});
        var columns = encoding.facet && encoding.facet.columns !== undefined && encoding.facet.columns !== null ? encoding.facet.columns : node.columns;
        found.push({ view: node, panel: node, def: def, columns: columns, rows: rows, filtered: changed, encoded: true });
      }
    }
    visit(spec, undefined, false);
    if (blocked || found.length !== 1) return null;
    var f = found[0], view = f.view, panel = f.panel, def = f.def;
    if (!sizable(panel.width) || panel.height !== undefined && typeof panel.height !== 'number' && panel.height !== 'container') return null;
    var grid = 'row' in def || 'column' in def;
    var wrapField = grid ? null : fieldOf(def);
    var columnField = grid ? fieldOf(def.column) : null;
    var count = f.filtered ? null : distinct(f.rows, wrapField !== null ? wrapField : columnField);
    var columns;
    if (grid) {
      // A grid's columns are its column field's values; a grid with rows only has one.
      if (!def.column) columns = 1;
      else if (count) columns = count;
      else return null;
    } else {
      var declared = typeof f.columns === 'number' && f.columns % 1 === 0 && f.columns > 0 ? f.columns : null;
      // Vega-Lite puts every panel of a facet without columns in one row.
      columns = Math.min(declared !== null ? declared : (count || Infinity), count || Infinity);
      if (!isFinite(columns)) return null;
    }
    var spacing = typeof view.spacing === 'number' ? view.spacing
      : isObject(view.spacing) && typeof view.spacing.column === 'number' ? view.spacing.column
        : spec.config && spec.config.facet && typeof spec.config.facet.spacing === 'number' ? spec.config.facet.spacing : FIT.spacing;
    return { view: view, panel: panel, wrap: !grid, columns: columns, count: count, spacing: spacing, encoded: !!f.encoded };
  }

  function heightFor(panel) {
    return Math.round(Math.min(FIT.maxHeight, Math.max(FIT.minHeight, panel * FIT.aspect)));
  }

  // Columns and panel size for a container width. A wrapped facet drops columns until its panels are at least
  // FIT.minPanel wide, or it has one; panels keep ggplot's order, row by row.
  function fitPlan(layout, width, overhead) {
    if (overhead === undefined) overhead = FIT.overhead;
    var columns = layout.columns;
    function panelAt(n) { return Math.floor((width - overhead - layout.spacing * (n - 1)) / n); }
    if (layout.wrap) while (columns > 1 && panelAt(columns) < FIT.minPanel) columns -= 1;
    var panel = Math.max(FIT.floor, panelAt(columns));
    return { columns: columns, panel: panel, height: heightFor(panel) };
  }

  // A copy of spec in which every object on the way to target is new; target's copy is returned too.
  function copyPath(spec, target) {
    var copy = null;
    function walk(node) {
      if (node === target) { copy = assign({}, node); return copy; }
      if (Array.isArray(node)) {
        var changed = false;
        var out = node.map(function (item) { var next = walk(item); if (next !== item) changed = true; return next; });
        return changed ? out : node;
      }
      if (!isObject(node)) return node;
      var result = node;
      CONCAT.concat(['spec']).forEach(function (key) {
        if (node[key] === undefined) return;
        var next = walk(node[key]);
        if (next !== node[key]) { if (result === node) result = assign({}, node); result[key] = next; }
      });
      return result;
    }
    var root = walk(spec);
    return { root: root, copy: copy };
  }

  // The specification with the planned panel size and columns. The original is left unchanged.
  function fittedSpec(spec, layout, plan) {
    var path = copyPath(spec, layout.view), view = path.copy;
    if (!view) return spec;
    var panel = view;
    if (layout.panel !== layout.view) {
      panel = assign({}, layout.panel);
      view.spec = panel;
    }
    panel.width = plan.panel;
    if (panel.height === undefined || panel.height === 'container') panel.height = plan.height;
    if (layout.wrap && plan.columns !== layout.columns) {
      if (layout.encoded && view.encoding && isObject(view.encoding.facet)) {
        view.encoding = assign({}, view.encoding, { facet: assign({}, view.encoding.facet, { columns: plan.columns }) });
      } else view.columns = plan.columns;
    }
    // A fitted view that held width: "container" no longer needs autosize fit, which facets don't support.
    if (layout.encoded && isObject(panel.autosize) && panel.autosize.type === 'fit') delete panel.autosize;
    return path.root;
  }

  function drawnWidth(result) {
    var host = result && result.view && result.view.container ? result.view.container() : null;
    var node = host && host.querySelector ? host.querySelector('svg, canvas') : null;
    var width = node && node.getBoundingClientRect ? node.getBoundingClientRect().width : NaN;
    return isFinite(width) && width > 0 ? width : null;
  }

  // Draws spec with embed into element at the given container width. A facet that can fit is sized to it, drawn,
  // measured, and corrected; anything else draws as given. On error the unfitted spec draws. stale() says when a newer
  // render has replaced this one, so a superseded fit stops early.
  function fitChart(embed, element, spec, options, width, stale) {
    var layout = isFinite(width) && width > 0 ? facetLayout(spec) : null;
    if (!layout) return Promise.resolve(embed(element, spec, options));
    var result = null, plan = fitPlan(layout, width);
    function draw(next) {
      if (result && result.finalize) result.finalize();
      element.textContent = '';
      return Promise.resolve(embed(element, fittedSpec(spec, layout, next), options)).then(function (r) { result = r; return r; });
    }
    // Everything but the panels keeps its size, so the difference spreads over the drawn columns. A second pass runs
    // only when the first leaves the chart wider than the container, as when its columns changed and the last tick
    // label moved; it keeps the columns it has.
    function correct(pass) {
      if (pass >= 2 || (stale && stale())) return result;
      var drawn = drawnWidth(result);
      if (drawn === null || drawn <= width + 0.5 && (pass > 0 || drawn >= width - 4)) return result;
      var overhead = drawn - plan.panel * plan.columns - layout.spacing * (plan.columns - 1);
      var next = pass === 0 ? fitPlan(layout, width, overhead)
        : fitPlan(assign({}, layout, { columns: plan.columns, wrap: false }), width, overhead);
      if (next.columns === plan.columns && next.panel === plan.panel) return result;
      plan = next;
      return draw(plan).then(function () { return correct(pass + 1); });
    }
    return draw(plan).then(function () { return correct(0); }).then(function (r) {
      r.fitted = plan;
      return r;
    }, function () {
      if (result && result.finalize) result.finalize();
      element.textContent = '';
      return embed(element, spec, options);
    });
  }

  function target(el) {
    var view = el.querySelector(':scope > [data-phiz-view]');
    if (!view) {
      view = document.createElement('div');
      view.setAttribute('data-phiz-view', '');
      view.setAttribute('wire:ignore', '');
      el.appendChild(view);
    }
    return view;
  }

  // The page's text color on a dark page: the dark variant's title color, which is phiz's dark text color.
  var DARK_TEXT = '#E4E4E7';

  // Redraws fitted facets when their container's width changes, FIT.delay ms after the last change.
  var resizeObserver = null;
  var resizeTimers = new WeakMap();

  function resized(el) {
    resizeTimers.delete(el);
    var state = views.get(el);
    if (!el.isConnected || !state) { if (resizeObserver) resizeObserver.unobserve(el); return; }
    if (state.width !== null && Math.abs(target(el).clientWidth - state.width) >= 1) render(el, true);
  }

  function watchSize(el) {
    if (typeof ResizeObserver !== 'function') return;
    if (!resizeObserver) {
      resizeObserver = new ResizeObserver(function (entries) {
        entries.forEach(function (entry) {
          clearTimeout(resizeTimers.get(entry.target));
          resizeTimers.set(entry.target, setTimeout(function () { resized(entry.target); }, FIT.delay));
        });
      });
    }
    resizeObserver.observe(el);
  }

  function render(el, force) {
    var embed = Phiz.embed || window.vegaEmbed;
    if (!embed) { pending = true; return; }
    var json = el.getAttribute('data-phiz');
    var optionsJson = el.getAttribute('data-phiz-options') || '';
    var options = parse(optionsJson, {});
    var isDark = pageDark(options);
    var key = json + '\u0000' + optionsJson + '\u0000' + (isDark ? 'dark' : 'light');
    var state = views.get(el);
    if (state && state.key === key && force !== true) return;
    var spec = parse(json, null);
    if (!spec) return;
    var fit = options.fit !== false;
    delete options.fit;
    if (options.theme === 'auto') {
      if (isDark) options.theme = 'dark'; else delete options.theme;
    }
    if (isDark) {
      var variant = spec.usermeta && spec.usermeta.phiz && spec.usermeta.phiz.dark;
      if (variant) {
        // Literal greys the author set follow the page's text color; the dark variant then sets phiz's own colors.
        var text = variant.title && variant.title.color;
        var background = pageBackground(el);
        spec = darkLiteralColors(spec, rgbaOf(text) ? text : DARK_TEXT, {
          background: background ? 'rgb(' + background[0] + ', ' + background[1] + ', ' + background[2] + ')' : null
        });
        spec.config = merge(spec.config, variant);
        darken(spec);
      }
      if (options.tooltip !== false) options.tooltip = merge({ theme: 'dark' }, typeof options.tooltip === 'object' ? options.tooltip : {});
    }
    if (state && state.view) state.view.finalize();
    // Each render draws into its own element, so a slow, superseded render cannot replace a newer chart.
    var token = {};
    var holder = document.createElement('div');
    var view = target(el);
    view.appendChild(holder);
    var layout = fit ? facetLayout(spec) : null;
    var width = layout ? view.clientWidth : null;
    views.set(el, { key: key, token: token, view: null, width: width });
    if (layout) watchSize(el);
    function stale() { var current = views.get(el); return !current || current.token !== token; }
    var drawing = layout ? fitChart(embed, holder, spec, options, width, stale) : Promise.resolve(embed(holder, spec, options));
    drawing.then(function (result) {
      if (stale()) { result.view.finalize(); holder.remove(); return; }
      Array.prototype.slice.call(holder.parentNode.children).forEach(function (child) { if (child !== holder) child.remove(); });
      views.get(el).view = result.view;
      el.dispatchEvent(new CustomEvent('phiz:rendered', { detail: { view: result.view }, bubbles: true }));
    }).catch(function (error) {
      if (stale()) { holder.remove(); return; }
      console.error('phiz:', error);
      holder.textContent = 'Chart error: ' + error.message;
    });
  }

  function load(el) {
    if (el.hasAttribute('data-phiz') || el.getAttribute('data-phiz-deferred') === 'loading') return;
    var link = el.querySelector('a[data-phiz-spec]');
    if (!link) return;
    el.setAttribute('data-phiz-deferred', 'loading');
    fetch(link.href).then(function (response) {
      if (!response.ok) throw new Error(response.status + ' ' + response.statusText);
      return response.text();
    }).then(function (json) {
      el.setAttribute('data-phiz-deferred', 'loaded');
      el.setAttribute('data-phiz', json);
    }).catch(function (error) {
      el.setAttribute('data-phiz-deferred', 'failed');
      console.error('phiz: cannot load ' + link.href, error);
    });
  }

  var nearby = window.IntersectionObserver ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) { nearby.unobserve(entry.target); load(entry.target); }
    });
  }, { rootMargin: '200px' }) : null;

  function defer(el) {
    if (el.hasAttribute('data-phiz') || el.getAttribute('data-phiz-deferred')) return;
    if (nearby) nearby.observe(el); else load(el);
  }

  function scan(root) {
    if (root.nodeType !== 1) return;
    if (root.hasAttribute('data-phiz')) render(root);
    root.querySelectorAll('[data-phiz]').forEach(render);
    if (root.hasAttribute('data-phiz-deferred')) defer(root);
    root.querySelectorAll('[data-phiz-deferred]').forEach(defer);
  }

  function release(root) {
    if (root.nodeType !== 1) return;
    var nodes = root.hasAttribute('data-phiz') ? [root] : [];
    root.querySelectorAll('[data-phiz]').forEach(function (n) { nodes.push(n); });
    nodes.forEach(function (n) {
      if (n.isConnected) return;
      var state = views.get(n);
      if (state && state.view) state.view.finalize();
      if (resizeObserver) resizeObserver.unobserve(n);
      views.delete(n);
    });
  }

  var pending = false;
  var Phiz = window.Phiz = {
    embed: null,
    render: function (el) { render(el); },
    scan: function () { scan(document.documentElement); },
    view: function (el) { var s = views.get(el); return s ? s.view : null; },
    // The rules behind the fit and the dark colors, for tests and for pages that draw Vega-Lite themselves.
    fit: { FIT: FIT, facetLayout: facetLayout, fitPlan: fitPlan, fittedSpec: fittedSpec, heightFor: heightFor, fitChart: fitChart },
    colors: { greyLevel: greyLevel, darkGrey: darkGrey, darkLiteralColors: darkLiteralColors, parseColor: parseColor, pageBackground: pageBackground }
  };

  new MutationObserver(function (mutations) {
    mutations.forEach(function (m) {
      if (m.type === 'attributes') { render(m.target); return; }
      m.addedNodes.forEach(scan);
      m.removedNodes.forEach(release);
    });
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phiz', 'data-phiz-options'] });

  if (dark && dark.addEventListener) dark.addEventListener('change', function () { Phiz.scan(); });
  // Redraw when the page's dark class changes.
  var wasDark = document.documentElement.classList.contains('dark');
  new MutationObserver(function () {
    var isDark = document.documentElement.classList.contains('dark');
    if (isDark !== wasDark) { wasDark = isDark; Phiz.scan(); }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  function start() { pending = false; Phiz.scan(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.addEventListener('load', function () { if (pending) start(); });
})();
