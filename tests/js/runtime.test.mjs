// Tests for phiz's browser runtime (resources/js/phiz.js): the facet fit and the dark-page literal greys, which port
// framework-embed's chart-fit.js and chart-colors.js. The expected values are framework-embed's own, so the two
// libraries keep one rule. Run with `node --test tests/js`; tests/Unit/RuntimeTest.php runs it under Pest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// A small stand-in for the DOM: enough for phiz.js to load, find its containers, and draw into them.
class FakeElement {
    constructor(tag) { this.tagName = tag; this.attributes = {}; this.children = []; this.parentNode = null; this.textContent = ''; this.clientWidth = 0; this.listeners = {}; this.isConnected = true; this.nodeType = 1; this.background = 'rgba(0, 0, 0, 0)'; }
    get parentElement() { return this.parentNode; }
    get classList() { return { contains: (name) => (this.attributes.class || '').split(' ').includes(name) }; }
    getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    hasAttribute(name) { return name in this.attributes; }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    querySelectorAll(selector) {
        if (selector === ':scope > [data-phiz-view]') return this.children.filter((c) => c.hasAttribute('data-phiz-view'));
        const out = [];
        const attr = /^\[([\w-]+)\]$/.exec(selector);
        const walk = (node) => node.children.forEach((c) => {
            if (attr ? c.hasAttribute(attr[1]) : selector.split(', ').includes(c.tagName)) out.push(c);
            walk(c);
        });
        walk(this);
        return out;
    }
    dispatchEvent(event) { (this.listeners[event.type] || []).forEach((f) => f(event)); }
    addEventListener(type, f) { (this.listeners[type] ||= []).push(f); }
    getBoundingClientRect() { return { width: this.drawnWidth || 0, height: 300 }; }
}

function load({ dark = false, background = null } = {}) {
    const root = new FakeElement('html');
    if (dark) root.setAttribute('class', 'dark');
    if (background) root.background = background;
    const observed = [];
    const window = {
        matchMedia: () => ({ matches: false, addEventListener() {} }),
        addEventListener() {},
        ResizeObserver: class { observe(el) { observed.push(el); } unobserve() {} },
    };
    const document = { documentElement: root, readyState: 'complete', createElement: (tag) => new FakeElement(tag), addEventListener() {} };
    const context = {
        window, document, console, Promise, JSON, Math, Object, Array, String, Number, WeakMap, setTimeout, clearTimeout,
        isFinite, parseFloat, parseInt,
        MutationObserver: class { observe() {} },
        ResizeObserver: window.ResizeObserver,
        getComputedStyle: (el) => ({ backgroundColor: el.background }),
        CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
    };
    vm.createContext(context);
    vm.runInContext(readFileSync(new URL('../../resources/js/phiz.js', import.meta.url), 'utf8'), context);
    return { Phiz: window.Phiz, root, observed };
}

const { Phiz } = load();
const { FIT, facetLayout, fitPlan, fittedSpec, heightFor, fitChart } = Phiz.fit;
const { greyLevel, darkGrey, darkLiteralColors, pageBackground } = Phiz.colors;
// Values cross the vm boundary; compare their JSON.
const same = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
const has = (actual, expected) => { for (const [k, v] of Object.entries(expected)) same(actual[k], v); };

const rows = [4, 6, 8, 4, 8].map((cyl, i) => ({ x: i, y: i * 2, cyl }));
const panelSpec = () => ({ width: 'container', layer: [{ mark: 'rect' }, { mark: 'line', encoding: { x: { field: 'x', type: 'quantitative' } } }] });
// The shape phiz compiles a facetWrap() with a caption to.
const phizFacet = () => ({
    $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
    title: 'Fuel economy by weight',
    vconcat: [{
        title: { text: 'Grey band: 15 to 25 mpg.', orient: 'bottom' },
        data: { values: rows },
        facet: { field: 'cyl', type: 'nominal', title: null },
        columns: 3,
        spec: panelSpec(),
    }],
});

test('the fit constants match framework-embed', () => {
    has(FIT, { overhead: 70, spacing: 20, minPanel: 120, aspect: 0.9, minHeight: 140, maxHeight: 300, floor: 40, delay: 250 });
});

test('finds a wrapped facet inside a vconcat, with its panel count from the inline rows', () => {
    const spec = phizFacet();
    const layout = facetLayout(spec);
    has(layout, { wrap: true, columns: 3, count: 3, spacing: 20, encoded: false });
    assert.equal(layout.view, spec.vconcat[0]);
    assert.equal(layout.panel, spec.vconcat[0].spec);
});

test('reads top-level facets, hconcat wrappers, named datasets, spacing, and fewer values than columns', () => {
    const top = { data: { name: 'd' }, datasets: { d: rows }, facet: { field: 'cyl' }, columns: 4, spacing: 8, spec: { mark: 'point' } };
    has(facetLayout(top), { columns: 3, count: 3, spacing: 8 });
    const wrapped = { hconcat: [{ mark: 'bar', width: 100 }, { data: { values: rows }, facet: { field: 'cyl' }, spec: { mark: 'point' } }] };
    has(facetLayout(wrapped), { columns: 3, wrap: true });
    has(facetLayout({ facet: { field: 'cyl' }, columns: 2, spacing: { column: 12 }, spec: { mark: 'point' } }), { columns: 2, count: null, spacing: 12 });
});

test('reads facet and column encodings', () => {
    has(facetLayout({ data: { values: rows }, mark: 'point', encoding: { facet: { field: 'cyl', columns: 2 } } }), { wrap: true, columns: 2, encoded: true });
    has(facetLayout({ data: { values: rows }, mark: 'point', encoding: { column: { field: 'cyl' }, row: { field: 'x' } } }), { wrap: false, columns: 3, encoded: true });
    has(facetLayout({ data: { values: rows }, mark: 'point', encoding: { row: { field: 'cyl' } } }), { wrap: false, columns: 1 });
});

test('counts no panels from rows a transform may change, and falls back to the declared columns', () => {
    const spec = phizFacet();
    spec.vconcat[0].transform = [{ filter: 'datum.cyl > 4' }];
    has(facetLayout(spec), { columns: 3, count: null });
});

test('leaves single views, set panel widths, repeats, several facets, Vega, and unknown sizes alone', () => {
    const sized = phizFacet();
    sized.vconcat[0].spec.width = 200;
    for (const spec of [
        { mark: 'bar' }, { layer: [{ mark: 'line' }] }, sized,
        { facet: { field: 'cyl' }, spec: { mark: 'point' } },
        { mark: 'point', encoding: { column: { field: 'cyl' } } },
        { vconcat: [phizFacet().vconcat[0], phizFacet().vconcat[0]] },
        { repeat: ['a', 'b'], spec: { mark: 'point' } },
        { vconcat: [{ repeat: ['a'], spec: { mark: 'point' } }, phizFacet().vconcat[0]] },
        { $schema: 'https://vega.github.io/schema/vega/v5.json', marks: [] },
        null, 'facet',
    ]) {
        assert.equal(facetLayout(spec), null, JSON.stringify(spec));
    }
});

test('shares the width evenly, after the axis and the spacing', () => {
    const layout = facetLayout(phizFacet());
    same(fitPlan(layout, 1068), { columns: 3, panel: Math.floor((1068 - 70 - 40) / 3), height: 287 });
    same(fitPlan(layout, 688), { columns: 3, panel: 192, height: 173 });
    assert.equal(fitPlan(layout, 688, 50).panel, Math.floor((688 - 50 - 40) / 3));
});

test('drops columns of a wrapped facet on a narrow container, down to one; a grid keeps its columns', () => {
    const layout = facetLayout(phizFacet());
    assert.equal(fitPlan(layout, 340).columns, 2);
    same(fitPlan(layout, 200), { columns: 1, panel: 130, height: FIT.minHeight });
    const grid = facetLayout({ data: { values: rows }, mark: 'point', encoding: { column: { field: 'cyl' } } });
    has(fitPlan(grid, 200), { columns: 3, panel: FIT.floor });
});

test('keeps panels near square, between the minimum and Vega-Lite\'s default height', () => {
    assert.equal(heightFor(100), FIT.minHeight);
    assert.equal(heightFor(200), 180);
    assert.equal(heightFor(1000), FIT.maxHeight);
});

test('sets the panel size and columns on a copy', () => {
    const spec = phizFacet();
    const before = JSON.stringify(spec);
    const out = fittedSpec(spec, facetLayout(spec), { columns: 2, panel: 150, height: 160 });
    assert.equal(JSON.stringify(spec), before);
    has(out.vconcat[0], { columns: 2 });
    has(out.vconcat[0].spec, { width: 150, height: 160 });
    assert.equal(out.vconcat[0].spec.layer, spec.vconcat[0].spec.layer);
    assert.equal(out.vconcat[0].data, spec.vconcat[0].data);
});

test('keeps a set height and sizes an encoded facet on its own view', () => {
    const spec = { data: { values: rows }, mark: 'point', height: 90, autosize: { type: 'fit' }, encoding: { facet: { field: 'cyl', columns: 3 } } };
    const out = fittedSpec(spec, facetLayout(spec), { columns: 1, panel: 150, height: 160 });
    has(out, { width: 150, height: 90 });
    assert.equal(out.encoding.facet.columns, 1);
    assert.equal(out.autosize, undefined);
    assert.equal(spec.encoding.facet.columns, 3);
});

// A stand-in for vega-embed that draws an svg as wide as Vega would lay the facet out with a given axis width.
function fakeEmbed(axis = 52, fail = 0) {
    const specs = [];
    const embed = (element, spec) => {
        specs.push(spec);
        if (specs.length <= fail) return Promise.reject(new Error('bad size'));
        const facet = spec.vconcat ? spec.vconcat[0] : spec;
        const columns = Math.min(facet.columns ?? 3, 3);
        const svg = new FakeElement('svg');
        svg.drawnWidth = facet.spec && typeof facet.spec.width === 'number' ? axis + columns * facet.spec.width + 20 * (columns - 1) : 2000;
        element.appendChild(svg);
        return Promise.resolve({ view: { container: () => element, finalize() {} }, finalize() {} });
    };
    return { embed, specs };
}

test('measures the first drawing and corrects it to the container', async () => {
    const { embed, specs } = fakeEmbed(52);
    const element = new FakeElement('div');
    const result = await fitChart(embed, element, phizFacet(), {}, 688);
    assert.equal(specs.length, 2);
    assert.equal(specs[0].vconcat[0].spec.width, 192);
    assert.equal(specs[1].vconcat[0].spec.width, Math.floor((688 - 52 - 40) / 3));
    same(result.fitted, { columns: 3, panel: 198, height: 178 });
});

test('draws once when the first drawing fits, and draws other specs and zero widths unchanged', async () => {
    const fits = fakeEmbed(70);
    assert.equal((await fitChart(fits.embed, new FakeElement('div'), phizFacet(), {}, 688)).fitted.panel, 192);
    assert.equal(fits.specs.length, 1);
    const other = fakeEmbed();
    const single = { mark: 'bar', width: 'container' };
    const facet = phizFacet();
    assert.equal((await fitChart(other.embed, new FakeElement('div'), single, {}, 600)).fitted, undefined);
    await fitChart(other.embed, new FakeElement('div'), facet, {}, 0);
    assert.equal(other.specs[0], single);
    assert.equal(other.specs[1], facet);
});

test('falls back to the spec as given when a fitted drawing fails', async () => {
    const { embed, specs } = fakeEmbed(70, 1);
    const spec = phizFacet();
    await fitChart(embed, new FakeElement('div'), spec, {}, 688);
    assert.equal(specs[1], spec);
});

const FG = 'rgba(230, 230, 230, 1)';
const BG = 'rgb(20, 20, 20)';

test('reads grey levels from hex, rgb(), hsl(), and CSS names', () => {
    same(greyLevel('#E5E5E5'), { level: 229, alpha: 1 });
    same(greyLevel('#000'), { level: 0, alpha: 1 });
    same(greyLevel('#0008'), { level: 0, alpha: 136 / 255 });
    same(greyLevel('#7f7f7f80'), { level: 127, alpha: 128 / 255 });
    same(greyLevel('rgb(229, 229, 229)'), { level: 229, alpha: 1 });
    same(greyLevel('rgba(0, 0, 0, 0.5)'), { level: 0, alpha: 0.5 });
    same(greyLevel('rgb(0 0 0 / 50%)'), { level: 0, alpha: 0.5 });
    same(greyLevel('rgb(100%, 100%, 100%)'), { level: 255, alpha: 1 });
    same(greyLevel('hsl(0, 0%, 50%)'), { level: 127.5, alpha: 1 });
    same(greyLevel('Black'), { level: 0, alpha: 1 });
    same(greyLevel('lightgrey'), { level: 211, alpha: 1 });
    same(greyLevel('white'), { level: 255, alpha: 1 });
    for (const value of ['#3366FF', '#E5E5E6', 'rgb(1, 2, 3)', 'hsl(200, 50%, 50%)', 'steelblue', 'transparent', 'none', '', 'url(#a)', null, 3]) {
        assert.equal(greyLevel(value), null, String(value));
    }
});

test('a dark grey keeps its light-page contrast in the foreground color', () => {
    assert.equal(darkGrey('#E5E5E5', FG), 'rgba(230, 230, 230, 0.102)');
    assert.equal(darkGrey('black', FG), 'rgba(230, 230, 230, 1)');
    assert.equal(darkGrey('#FFFFFF', FG), 'rgba(230, 230, 230, 0)');
    assert.equal(darkGrey('rgba(0, 0, 0, 0.5)', FG), 'rgba(230, 230, 230, 0.5)');
    assert.equal(darkGrey('#000', [10, 20, 30, 0.8]), 'rgba(10, 20, 30, 0.8)');
    assert.equal(darkGrey('#000', '#e4e4e7'), 'rgba(228, 228, 231, 1)');
    assert.equal(darkGrey('#3366FF', FG), '#3366FF');
    assert.equal(darkGrey('steelblue', FG), 'steelblue');
    assert.equal(darkGrey('black', 'not a color'), 'black');
});

test('a dark grey mixes the page background toward the foreground when the background is known', () => {
    assert.equal(darkGrey('#FFFFFF', FG, BG), 'rgba(20, 20, 20, 1)');
    assert.equal(darkGrey('black', FG, BG), 'rgba(230, 230, 230, 1)');
    assert.equal(darkGrey('#E5E5E5', FG, BG), 'rgba(41, 41, 41, 1)');
    assert.equal(darkGrey('#808080', '#e4e4e7', 'rgb(24, 24, 27)'), 'rgba(126, 126, 129, 1)');
    assert.equal(darkGrey('rgba(0, 0, 0, 0.5)', FG, BG), 'rgba(230, 230, 230, 0.5)');
    // A foreground with alpha is laid over the background first.
    assert.equal(darkGrey('#000', [230, 230, 230, 0.5], [20, 20, 20]), 'rgba(125, 125, 125, 1)');
    assert.equal(darkGrey('#3366FF', FG, BG), '#3366FF');
    for (const background of [null, undefined, 'transparent', 'rgba(0, 0, 0, 0)', 'not a color']) {
        assert.equal(darkGrey('#E5E5E5', FG, background), 'rgba(230, 230, 230, 0.102)', String(background));
    }
});

test('keeps pie separators as gaps and white labels readable in the background color', () => {
    const pie = { mark: { type: 'arc', stroke: '#FFFFFF', strokeWidth: 1 }, encoding: { theta: { field: 'n', type: 'quantitative' }, color: { field: 'g', type: 'nominal' } } };
    const slices = darkLiteralColors(pie, FG, { background: BG });
    assert.equal(slices.mark.stroke, 'rgba(20, 20, 20, 1)');
    same(slices.encoding.color, pie.encoding.color);
    const labels = darkLiteralColors({ layer: [
        { mark: 'bar', encoding: { color: { value: '#3366FF' } } },
        { mark: { type: 'text', color: 'white' } },
        { mark: 'text', encoding: { color: { value: '#FFF' } } },
    ] }, FG, { background: BG });
    assert.equal(labels.layer[0].encoding.color.value, '#3366FF');
    assert.equal(labels.layer[1].mark.color, 'rgba(20, 20, 20, 1)');
    assert.equal(labels.layer[2].encoding.color.value, 'rgba(20, 20, 20, 1)');
    const configured = darkLiteralColors({ mark: 'arc', config: { arc: { stroke: 'white' }, style: { band: { fill: '#E5E5E5' } } } }, FG, { background: BG });
    assert.equal(configured.config.arc.stroke, 'rgba(20, 20, 20, 1)');
    assert.equal(configured.config.style.band.fill, 'rgba(41, 41, 41, 1)');
});

test('finds the nearest background at least half opaque, or none', () => {
    const page = load();
    const outer = new FakeElement('div');
    const inner = new FakeElement('div');
    outer.appendChild(inner);
    assert.equal(page.Phiz.colors.pageBackground(inner), null);
    outer.background = 'rgba(24, 24, 27, 0.4)';
    assert.equal(page.Phiz.colors.pageBackground(inner), null);
    outer.background = 'rgb(24, 24, 27)';
    same(page.Phiz.colors.pageBackground(inner), [24, 24, 27, 1]);
    inner.background = 'rgba(255, 255, 255, 0.6)';
    same(page.Phiz.colors.pageBackground(inner), [255, 255, 255, 0.6]);
});

test('maps literal greys in marks, value encodings, conditions, composite parts, and config', () => {
    const band = { mark: { type: 'rect', fill: '#E5E5E5' }, encoding: { y: { field: 'lo', type: 'quantitative' } } };
    const lines = { mark: { type: 'line', opacity: 0.3 }, encoding: { color: { field: 'g', type: 'nominal', scale: { range: ['#000000', '#888888'] } } } };
    const facet = { vconcat: [{ facet: { field: 'set', type: 'nominal' }, spec: { layer: [band, lines] } }], data: { values: [{ fill: '#000000' }] } };
    const out = darkLiteralColors(facet, FG);
    assert.equal(out.vconcat[0].spec.layer[0].mark.fill, 'rgba(230, 230, 230, 0.102)');
    same(out.vconcat[0].spec.layer[1], lines);
    same(out.data, facet.data);
    assert.equal(facet.vconcat[0].spec.layer[0].mark.fill, '#E5E5E5');

    const text = darkLiteralColors({ mark: 'text', encoding: {
        color: { value: 'black', condition: { param: 'p', value: '#FFFFFF' } },
        stroke: { field: 's', type: 'nominal', condition: [{ test: 'datum.x', value: 'grey' }] },
        fill: { datum: '#000000' }, text: { value: '#000000' },
    } }, FG);
    same(text.encoding.color, { value: 'rgba(230, 230, 230, 1)', condition: { param: 'p', value: 'rgba(230, 230, 230, 0)' } });
    assert.equal(text.encoding.stroke.condition[0].value, 'rgba(230, 230, 230, 0.498)');
    same(text.encoding.fill, { datum: '#000000' });
    same(text.encoding.text, { value: '#000000' });

    const box = darkLiteralColors({ mark: { type: 'boxplot', color: '#3366FF', median: { color: 'black' }, outliers: { stroke: 'gray' } } }, FG);
    assert.equal(box.mark.color, '#3366FF');
    assert.equal(box.mark.median.color, 'rgba(230, 230, 230, 1)');
    assert.equal(box.mark.outliers.stroke, 'rgba(230, 230, 230, 0.498)');

    const configured = { mark: 'rect', config: { style: { 'phiz-band': { color: '#999999', opacity: 0.4 } }, rule: { color: '#000000' }, range: { category: ['#000000'] }, axis: { gridColor: '#DDDDDD' } } };
    const mapped = darkLiteralColors(configured, FG);
    same(mapped.config.style['phiz-band'], { color: 'rgba(230, 230, 230, 0.4)', opacity: 0.4 });
    assert.equal(mapped.config.rule.color, 'rgba(230, 230, 230, 1)');
    same(mapped.config.range, configured.config.range);
    same(mapped.config.axis, configured.config.axis);
    same(darkLiteralColors(configured, FG, { config: false }).config, configured.config);

    const selection = { mark: 'point', params: [{ name: 'b', select: { type: 'interval', mark: { fill: '#333333' } } }], transform: [{ calculate: "'#000000'", as: 'c' }] };
    same(darkLiteralColors(selection, FG), selection);
});

// A [data-phiz] container in a page, drawn with a fake vega-embed that records what it was given.
async function draw({ dark, spec, width = 688, options, background = null }) {
    const page = load({ dark, background });
    const { embed, specs } = fakeEmbed(70);
    const calls = [];
    page.Phiz.embed = (element, s, o) => { calls.push(o); return embed(element, s, o); };
    const el = new FakeElement('div');
    el.setAttribute('data-phiz', JSON.stringify(spec));
    if (options) el.setAttribute('data-phiz-options', JSON.stringify(options));
    const view = new FakeElement('div');
    view.setAttribute('data-phiz-view', '');
    view.clientWidth = width;
    el.appendChild(view);
    page.root.appendChild(el);
    await new Promise((resolve) => { el.addEventListener('phiz:rendered', resolve); page.Phiz.render(el); });
    return { specs, calls, observed: page.observed, el };
}

const banded = () => {
    const spec = phizFacet();
    spec.vconcat[0].spec.layer[0].mark = { type: 'rect', fill: '#E5E5E5' };
    spec.vconcat[0].spec.layer.push({ mark: { type: 'text', color: 'black' } });
    spec.config = { style: { 'phiz-band': { color: '#999999', opacity: 0.4 } } };
    spec.usermeta = { phiz: { dark: { title: { color: '#E4E4E7' }, style: { 'phiz-band': { color: '#FFFFFF', opacity: 0.16 } } } } };
    return spec;
};

test('a dark page draws literal greys in the dark text color, and the dark variant keeps its own colors', async () => {
    const { specs } = await draw({ dark: true, spec: banded() });
    const layers = specs[0].vconcat[0].spec.layer;
    assert.equal(layers[0].mark.fill, 'rgba(228, 228, 231, 0.102)');
    assert.equal(layers[2].mark.color, 'rgba(228, 228, 231, 1)');
    same(specs[0].config.style['phiz-band'], { color: '#FFFFFF', opacity: 0.16 });
});

test('a dark page with a background mixes literal greys from it toward the dark text color', async () => {
    const spec = banded();
    spec.vconcat[0].spec.layer.push({ mark: { type: 'arc', stroke: '#FFFFFF' } });
    const { specs } = await draw({ dark: true, spec, background: 'rgb(24, 24, 27)' });
    const layers = specs[0].vconcat[0].spec.layer;
    assert.equal(layers[0].mark.fill, 'rgba(45, 45, 48, 1)');
    assert.equal(layers[2].mark.color, 'rgba(228, 228, 231, 1)');
    assert.equal(layers[3].mark.stroke, 'rgba(24, 24, 27, 1)');
    same(specs[0].config.style['phiz-band'], { color: '#FFFFFF', opacity: 0.16 });
});

test('a light page, and a spec without a dark variant, keep their literal colors', async () => {
    const light = await draw({ dark: false, spec: banded() });
    assert.equal(light.specs[0].vconcat[0].spec.layer[0].mark.fill, '#E5E5E5');
    const own = banded();
    delete own.usermeta;
    const dark = await draw({ dark: true, spec: own });
    assert.equal(dark.specs[0].vconcat[0].spec.layer[0].mark.fill, '#E5E5E5');
});

test('a faceted chart fits its view and watches its width; fit: false and single views draw as given', async () => {
    const fitted = await draw({ dark: false, spec: phizFacet() });
    has(fitted.specs[0].vconcat[0].spec, { width: 192, height: 173 });
    assert.deepEqual(fitted.observed, [fitted.el]);
    assert.equal('fit' in fitted.calls[0], false);
    const off = await draw({ dark: false, spec: phizFacet(), options: { fit: false } });
    assert.equal(off.specs[0].vconcat[0].spec.width, 'container');
    assert.equal('fit' in off.calls[0], false);
    assert.deepEqual(off.observed, []);
    const single = await draw({ dark: false, spec: { mark: 'bar' } });
    same(single.specs[0], { mark: 'bar' });
    assert.deepEqual(single.observed, []);
});
