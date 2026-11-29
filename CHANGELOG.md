# Changelog

## Unreleased

- A faceted chart fits its container in the browser. Vega-Lite gives facet panels a fixed width, so a three-panel chart overflowed a narrow page and its last panel was cut off. The loader now shares the width among the panels, drops columns of a `facetWrap()` on a narrow container, keeps panels near square, and redraws when the width changes. Facets inside a stack or with a caption fit too. A panel width set in pixels is kept, and `['fit' => false]` turns fitting off. See [Rendering](https://phiz.phpstats.org/docs/rendering.html#in-the-browser).
- On a dark page, a literal grey, black, or white color on a layer keeps its light-page contrast: it becomes the mix of the page background and the dark text color, `B + (F - B) × (1 - v/255)` for a grey of level `v`. A `grey90` band drew as a bright slab and black text vanished; now the band is faint, black is the text color, and white is the background, so pie separators and white labels on bars still show. On a transparent page, a grey becomes the text color at alpha `1 - v/255`. Colors with a hue, scales, and schemes are unchanged, as are light pages and `theme('dark')` charts.
- Both rules match framework-embed's, so a chart looks the same in phiz's pages, Framework Cloud, and framework-embed.

## v0.6.7

- An annotation in a faceted plot whose layers bring their own data, as R's plot descriptions do, draws in every panel. It read the faceted rows before and drew nothing. Edge-to-edge bands such as `annotate('rect', xmin: -INF, xmax: INF, ...)` now work in facets.
- `facetWrap()` without `ncol` counts its panels from the layers' own rows when the plot has no data of its own. It counted none and stacked every panel in one column.

## v0.6.6

- A discrete y axis puts its first level at the bottom, as ggplot2 does, for every geom and for a discrete x turned by `coordFlip()`. Vega-Lite puts it at the top. `tile()` already did this; it now shares the rule. A plot that sets `scaleY(reverse:)` or sorts y keeps its own order.
- `errorbar(width:)` is the caps' width in data units, as in ggplot2: on a discrete axis one level is one unit, so `width: 0.2` is a fifth of the distance between levels. It was the cap length in pixels. Dodged error bars keep Vega-Lite's caps.
- `abline()` in a plot whose layers bring their own data, with no plot-level x field, spans the panel as ggplot2 draws it, clipped and without changing the scales. It works in facets.
- `facetWrap(sort:)` and `facetGrid(sort:)` set the panels' order, as a factor's levels do in ggplot2. Plot descriptions take `sort` in `facet`.
- Binned columns (`col()` with `xmin` and `xmax`) take an `order` mapping for their stacking order, as other columns do.

## v0.6.5

- The plot description schema accepts a color scheme given by name, such as `"scheme": "plasma"`. phiz itself already did.

## v0.6.4

### Plot descriptions

- `Plot::fromArray()` and `Plot::fromJson()` build a plot from a description: the plot's data, mappings, layers, scales, labels, facets, coordinates, and theme as plain JSON. Another program, such as R, can write one. See [Plot descriptions](https://phiz.phpstats.org/docs/descriptions.html).
- A description holds only data. phiz refuses raw Vega-Lite, Vega expressions, data from a URL, and the `url`, `href`, `expr`, and `signal` keys inside options, so a server can compile a description from any author. Errors name the place in the description, such as `layers[2].bins`.
- `schema/plot-description.schema.json` describes the format as JSON Schema (draft 7).

## v0.6.3

- `Contour::pretty()`, behind contour levels and binned-axis ticks, and the multivariate t fit behind `stat_ellipse(type: 't')` are reimplemented in a clean room: from specifications written from R's documentation, Kent, Tyler & Vardi (1994), MASS's documentation, and observed output, by an implementer who had not seen R's or MASS's source. Results are unchanged: they match R's `pretty()` on 11,564 random and edge-case ranges and ggplot2's ellipses on three datasets to 1e-13.
- Developed against phibble 0.8 and phplyr 0.4.8.
- THIRD_PARTY_NOTICES.md lists the projects whose behavior parts of phiz follow, the sources of independently written routines, and the bundled datasets' licenses.

## v0.6.2

### Statistics

- The statistics helpers accept phit's fit objects (`Phit\Fit`, from phit 0.6) as well as fit arrays: `coefplot()`, including a labelled list of fits, `residual_plot()`, `qq_plot()`, `fitted_plot()`, `scale_location_plot()`, `diagnostic_plots()`, `effect_plot()`, `predictions()`, `marginal_means()`, and `random_effects_plot()`. An object converts with its `toArray()`; any other object throws an `InvalidArgumentException`.

### Documentation

- Plain headings (Features, Installation, and noun labels), and the README states the MIT license with a link and the bundled datasets' sources.

### Development

- Developed against phibble 0.5 to 0.8.

## v0.6.1

### Charts

- **Text sizes.** `theme(baseSize:)` is in points, as ggplot2's `base_size` is, converted at 96 dpi: the default of 11 gives axis labels of 11.7 pixels and titles of 14.7. Charts without a theme have 11-pixel labels and 12-pixel titles, in place of Vega-Lite's 10 and 11.
- **Discrete labels.** Labels on a discrete x axis stay horizontal unless they would collide. With a container width, the browser decides from the chart's width. Flipped plots and angles set through a theme or scale are left alone.
- **Ticks.** Binned axes get R's `pretty()` breaks in place of a tick at every bin, and date axes about six ticks.
- **Tooltips.** Rules, such as reference lines and interval bars, have no tooltip. A layer shows only the plot's tooltip fields it has. Numbers are formatted to four significant digits, and `coefplot()` lists standard errors and p-values only when the fit reports them.
- **Dark mode.**
  - The gray theme's panel is a faint lift, with grid lines like the other themes'.
  - Category colors are lighter.
  - Sequential schemes lose their darkest end.
  - Faint points are more opaque.
  - Boxplot whiskers, the brush rectangle, crossbars, ellipses, intervals, and `interval_plot()` and `effect_plot()` lines take light colors.
- **Styles.** Interval, outline, fill, and inner-interval colors come from named styles in the config (`phiz-interval`, `phiz-outline`, `phiz-fill`, and `phiz-inner`), and errorbars from `config.errorbar`. Light colors are unchanged.

### Documentation

- The violin and boxplot examples use theme colors with visible points, the landing example's output is regenerated, and the project is named PHPstats in prose.

## v0.6.0

### Charts

- **Dark mode.** Charts follow a page's dark mode: `<html class="dark">`, or the vega-embed option `['theme' => 'auto']` with a dark system color scheme. Each top-level specification carries a dark variant of its theme in `usermeta.phiz.dark`: a transparent background, muted grid lines, light text, and lighter default marks, fitted lines, and bands. The loader merges it over the spec's config on dark pages, uses dark tooltips, and redraws charts when the page switches. Colors set on a layer or scale are kept, and `theme('dark')` charts are unchanged.
- **Ticks.** Continuous axes ask for about five ticks (`config.axisQuantitative.tickCount`), as R's `pretty()` gives, instead of Vega-Lite's one tick per 40 pixels.
- **Tooltips on derived layers.** A fitted line or band, a summary, a density, or any layer whose rows are computed or aggregated no longer inherits the plot's tooltip fields, which do not exist there. It shows its own x, y, and band bounds to four significant digits.
- **Fit and band colors.** `smooth()` lines, bands, and density contours take their colors from the named styles `phiz-fit` and `phiz-band` in the config, so themes can recolor them. Light colors are unchanged.
- Every specification now has a `config` with these defaults.

### Statistics

- The statistics helpers' docblocks, errors, and documentation use phit 0.4's function names: `fit_ols`, `fit_generalized_linear`, `fit_mixed_gaussian`, `fit_mixed_logistic`, `fit_ols_matrix`, and `fit_logistic_matrix`. Fits from phit 0.3's names have the same shape and still work.

### Documentation

- A Functions and methods index lists every function and method with its purpose and a link, and each reference page lists its entries in its table of contents. Thin reference entries have descriptions.
- Benchmark and verification records in `site/`: agreement with R (with an R script that regenerates the references), Vega-Lite schema validity, snapshots, pipe and method-chain equivalence, vl-convert export, and benchmarks of large-data binning, small plots, and static export.
- Every example uses real data, and the guides are shorter, with tables for options and conversions.

### Development

- Developed against phit-polyfill 0.4 and phibble 0.5 to 0.7. Runtime requirements are unchanged: PHP 8.3 to 8.5 and the json extension.

Earlier releases: <https://github.com/phpstats/phiz/releases>.
