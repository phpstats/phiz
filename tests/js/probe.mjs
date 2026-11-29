// Reads a Vega-Lite spec on stdin and prints what phiz.js's runtime makes of it: the facet it would fit, the plan at a
// given width, and the spec as a dark page draws it, over an optional page background. tests/Unit/RuntimeTest.php
// uses it on specs phiz compiles.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const width = Number(process.argv[2] || 688);
const background = process.argv[3] || null;
const window = { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {} };
const document = { documentElement: { classList: { contains: () => false } }, readyState: 'loading', addEventListener() {} };
const context = { window, document, console, Promise, JSON, Math, Object, Array, String, Number, WeakMap, setTimeout, clearTimeout, isFinite, parseFloat, parseInt, MutationObserver: class { observe() {} } };
vm.createContext(context);
vm.runInContext(readFileSync(new URL('../../resources/js/phiz.js', import.meta.url), 'utf8'), context);
const { fit, colors } = window.Phiz;
const spec = JSON.parse(readFileSync(0, 'utf8'));
const layout = fit.facetLayout(spec);
const plan = layout ? fit.fitPlan(layout, width) : null;
const variant = spec.usermeta?.phiz?.dark;
process.stdout.write(JSON.stringify({
    layout: layout && { wrap: layout.wrap, columns: layout.columns, count: layout.count, spacing: layout.spacing },
    plan,
    fitted: layout ? fit.fittedSpec(spec, layout, plan) : null,
    dark: variant ? colors.darkLiteralColors(spec, variant.title?.color ?? '#E4E4E7', { background }) : null,
}));
