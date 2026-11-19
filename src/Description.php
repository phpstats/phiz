<?php

declare(strict_types=1);

namespace Phiz;

use InvalidArgumentException;
use JsonException;
use ReflectionMethod;
use ReflectionNamedType;
use Throwable;

/**
 * Builds a Plot from a plot description: plain data, safe to accept from another program or another person.
 *
 *     {
 *       "phiz": 1,
 *       "data": [{"x": 1, "y": 2, "g": "a"}, ...],
 *       "aes": {"x": "x", "y": "y", "color": {"field": "g", "type": "nominal"}},
 *       "layers": [{"geom": "point", "alpha": 0.6}, {"geom": "smooth", "method": "lm"}],
 *       "scales": {"color": {"values": ["#E41A1C", "#377EB8"], "name": "Group"}},
 *       "labels": {"title": "A title", "x": "X axis"},
 *       "facet": {"type": "wrap", "facets": ["h"], "ncol": 2},
 *       "coord": {"type": "cartesian", "flip": false, "ylim": [0, 10]},
 *       "theme": {"preset": "minimal", "legendPosition": "bottom"}
 *     }
 *
 * A description can only say what phiz's own methods say. It has no way to pass raw Vega-Lite, Vega expressions, or
 * data from a URL: no raw(), layer(), transform(), param(), filter:, string label expressions, or Data::url(). Every
 * value it takes is data, so the specification it compiles to loads nothing and runs nothing the description did not
 * hold. schema/plot-description.schema.json describes the same format for other languages.
 */
final class Description
{
    public const VERSION = 1;

    private const KEYS = ['phiz', 'data', 'aes', 'layers', 'scales', 'labels', 'facet', 'coord', 'theme', 'width', 'height', 'description', 'tooltip'];

    /** Geoms a layer can name, each the Plot method of the same name. */
    public const GEOMS = [
        'point', 'jitter', 'line', 'path', 'step', 'area', 'ribbon', 'bar', 'col', 'histogram', 'freqpoly', 'density',
        'boxplot', 'violin', 'errorbar', 'linerange', 'pointrange', 'hline', 'vline', 'abline', 'rule', 'segment',
        'text', 'label', 'tile', 'raster', 'rect', 'bin2d', 'hex', 'smooth', 'density2d', 'density2dFilled', 'contour',
        'contourFilled', 'polygon', 'summary', 'crossbar', 'ellipse', 'count', 'annotate', 'rug', 'ecdf', 'qq', 'qqLine',
        'arc', 'pie',
    ];

    /** Layer options that are not data: Vega expressions and raw Vega-Lite. */
    private const BARRED_OPTIONS = ['filter', 'raw'];

    /**
     * Fixed visual properties a layer may set beyond its method's named options: ggplot2's names and the Vega-Lite
     * mark properties that only draw. None of them loads a URL or evaluates an expression.
     */
    public const STYLE = [
        'alpha', 'color', 'colour', 'fill', 'size', 'linewidth', 'linetype', 'shape', 'stroke', 'strokeWidth',
        'strokeDash', 'strokeCap', 'strokeJoin', 'opacity', 'fillOpacity', 'strokeOpacity', 'angle', 'fontSize',
        'fontWeight', 'fontStyle', 'align', 'baseline', 'dx', 'dy', 'interpolate', 'filled', 'cornerRadius',
    ];

    private const SCALE_OPTIONS = [
        'type', 'domain', 'range', 'scheme', 'zero', 'nice', 'reverse', 'clamp', 'base', 'exponent', 'domainMid',
        'padding', 'interpolate', 'values', 'name', 'breaks', 'labels', 'format', 'position', 'guide', 'palette', 'identity',
    ];

    private const THEME_OPTIONS = [
        'preset', 'baseSize', 'font', 'legendPosition', 'background', 'panelBackground', 'panelBorder', 'grid',
        'titleAnchor', 'padding', 'xLabelAngle', 'yLabelAngle', 'legendDirection', 'legendTitle', 'axisLine', 'ticks',
        'gridColor', 'textColor', 'captionSize', 'captionColor', 'captionAnchor',
    ];

    private const FIELD_TYPES = ['quantitative', 'nominal', 'ordinal', 'temporal'];

    /** @param array<string, mixed> $description */
    public static function toPlot(array $description): Plot
    {
        $unknown = array_diff(array_keys($description), self::KEYS);
        if ($unknown !== []) {
            throw self::error('', 'has unknown key '.self::list($unknown).'. Known: '.implode(', ', self::KEYS).'.');
        }
        if (($description['phiz'] ?? null) !== self::VERSION) {
            throw self::error('phiz', 'must be '.self::VERSION.', the description format this version of phiz reads.');
        }

        $plot = Plot::of(
            isset($description['data']) ? self::data($description['data'], 'data') : null,
            self::aes($description['aes'] ?? [], 'aes'),
        );

        foreach (self::listOf($description['layers'] ?? [], 'layers') as $i => $layer) {
            $plot = self::layer($plot, $layer, "layers[{$i}]");
        }
        foreach (self::map($description['scales'] ?? [], 'scales') as $aesthetic => $scale) {
            $plot = self::scale($plot, (string) $aesthetic, $scale, "scales.{$aesthetic}");
        }
        if (isset($description['labels'])) {
            $labels = self::map($description['labels'], 'labels');
            foreach ($labels as $name => $label) {
                if ($label !== null && ! is_string($label)) {
                    throw self::error("labels.{$name}", 'must be a string or null.');
                }
            }
            $plot = $plot->labs(...$labels);
        }
        if (isset($description['facet'])) {
            $plot = self::facet($plot, self::map($description['facet'], 'facet'));
        }
        if (isset($description['coord'])) {
            $plot = self::coord($plot, self::map($description['coord'], 'coord'));
        }
        if (isset($description['theme'])) {
            $theme = self::map($description['theme'], 'theme');
            self::only($theme, self::THEME_OPTIONS, 'theme');
            $plot = self::call('theme', fn () => $plot->theme(...$theme));
        }
        if (isset($description['width']) || isset($description['height'])) {
            $plot = self::call('width', fn () => $plot->size($description['width'] ?? null, $description['height'] ?? null));
        }
        if (isset($description['description'])) {
            $plot = self::call('description', fn () => $plot->description($description['description']));
        }
        if (isset($description['tooltip'])) {
            $tooltip = $description['tooltip'];
            if (! is_bool($tooltip) && ! (is_array($tooltip) && array_is_list($tooltip) && self::strings($tooltip))) {
                throw self::error('tooltip', 'must be true, false, or a list of field names.');
            }
            $plot = $plot->tooltip($tooltip);
        }

        return $plot;
    }

    public static function fromJson(string $json): Plot
    {
        try {
            $description = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException $e) {
            throw new InvalidArgumentException('The plot description is not valid JSON: '.$e->getMessage(), previous: $e);
        }
        if (! is_array($description) || array_is_list($description)) {
            throw new InvalidArgumentException('A plot description is a JSON object.');
        }

        return self::toPlot($description);
    }

    // Parts.

    private static function layer(Plot $plot, mixed $layer, string $path): Plot
    {
        $layer = self::map($layer, $path);
        $geom = $layer['geom'] ?? null;
        if (! is_string($geom) || ! in_array($geom, self::GEOMS, true)) {
            throw self::error("{$path}.geom", 'must be one of '.implode(', ', self::GEOMS).'.');
        }
        unset($layer['geom']);

        if ($geom === 'annotate') {
            // annotate()'s own first argument is a geom, so the description names it "annotate".
            $layer = ['geom' => $layer['annotate'] ?? throw self::error("{$path}.annotate", 'names the geom to draw, such as "text".')] + $layer;
            unset($layer['annotate']);
        }

        $method = new ReflectionMethod(Plot::class, $geom);
        $named = [];
        $variadic = false;
        foreach ($method->getParameters() as $parameter) {
            $variadic = $variadic || $parameter->isVariadic();
            if (! $parameter->isVariadic()) {
                $named[$parameter->getName()] = $parameter;
            }
        }

        $args = [];
        foreach ($layer as $option => $value) {
            $option = (string) $option;
            $at = "{$path}.{$option}";
            if (in_array($option, self::BARRED_OPTIONS, true)) {
                throw self::error($at, 'is not part of a plot description, which holds no expressions or raw Vega-Lite.');
            }
            if ($option === 'aes') {
                $args['aes'] = self::aes($value, $at);
            } elseif ($option === 'data') {
                $args['data'] = $value === null ? null : self::data($value, $at);
            } elseif (isset($named[$option])) {
                $type = $named[$option]->getType();
                if ($type instanceof ReflectionNamedType && $type->getName() === 'Closure') {
                    throw self::error($at, 'takes a function, which a description cannot hold.');
                }
                self::plain($value, $at);
                $args[$option] = $value;
            } elseif ($variadic && in_array($option, self::STYLE, true)) {
                self::plain($value, $at);
                $args[$option] = $value;
            } else {
                $known = array_diff([...array_keys($named), ...($variadic ? self::STYLE : [])], self::BARRED_OPTIONS);
                throw self::error($at, "is not an option of {$geom}. Known: ".implode(', ', $known).'.');
            }
        }

        if ($geom === 'annotate') {
            foreach (['x', 'y', 'xmin', 'xmax', 'ymin', 'ymax', 'xend', 'yend'] as $position) {
                if (array_key_exists($position, $args)) {
                    $args[$position] = self::infinite($args[$position]);
                }
            }
        }

        return self::call($path, fn () => $plot->{$geom}(...$args));
    }

    private static function scale(Plot $plot, string $aesthetic, mixed $scale, string $path): Plot
    {
        $scale = self::map($scale, $path);
        self::only($scale, self::SCALE_OPTIONS, $path);
        if (isset($scale['labels']) && ! is_array($scale['labels'])) {
            throw self::error("{$path}.labels", 'must be a list of labels for the breaks, or a map from values to labels.');
        }
        if (isset($scale['guide'])) {
            if ($scale['guide'] === 'none') {
                $scale['guide'] = false;
            } elseif ($scale['guide'] !== false) {
                throw self::error("{$path}.guide", 'must be false or "none", which hides the guide.');
            }
        }
        foreach ($scale as $option => $value) {
            // values and labels are maps keyed by the data's own levels, which may be any string.
            in_array($option, ['values', 'labels'], true) ? self::levels($value, "{$path}.{$option}") : self::plain($value, "{$path}.{$option}");
        }

        return self::call($path, fn () => $plot->scale($aesthetic, ...$scale));
    }

    /** @param array<string, mixed> $facet */
    private static function facet(Plot $plot, array $facet): Plot
    {
        $type = $facet['type'] ?? null;
        unset($facet['type']);
        self::only($facet, match ($type) {
            'wrap' => ['facets', 'ncol', 'nrow', 'scales', 'labeller', 'sort'],
            'grid' => ['rows', 'cols', 'scales', 'labeller', 'sort'],
            default => throw self::error('facet.type', 'must be "wrap" or "grid".'),
        }, 'facet');
        foreach ($facet as $option => $value) {
            in_array($option, ['labeller', 'sort'], true) && is_array($value) ? self::levels($value, "facet.{$option}") : self::plain($value, "facet.{$option}");
        }

        return self::call('facet', fn () => $type === 'wrap' ? $plot->facetWrap(...$facet) : $plot->facetGrid(...$facet));
    }

    /** @param array<string, mixed> $coord */
    private static function coord(Plot $plot, array $coord): Plot
    {
        $type = $coord['type'] ?? 'cartesian';
        $flip = $coord['flip'] ?? false;
        unset($coord['type'], $coord['flip']);
        if (! is_bool($flip)) {
            throw self::error('coord.flip', 'must be true or false.');
        }
        self::only($coord, match ($type) {
            'cartesian' => ['xlim', 'ylim'],
            'fixed' => ['ratio', 'xlim', 'ylim'],
            'polar' => ['theta', 'start', 'direction', 'innerRadius'],
            default => throw self::error('coord.type', 'must be "cartesian", "fixed", or "polar".'),
        }, 'coord');
        foreach ($coord as $option => $value) {
            self::plain($value, "coord.{$option}");
        }

        $plot = self::call('coord', fn () => match ($type) {
            'cartesian' => $plot->coordCartesian(...$coord),
            'fixed' => $plot->coordFixed($coord['ratio'] ?? 1)->coordCartesian($coord['xlim'] ?? null, $coord['ylim'] ?? null),
            'polar' => $plot->coordPolar(...$coord),
        });

        return $flip ? $plot->coordFlip() : $plot;
    }

    /** Mappings: phiz shorthand strings ("hwy", "year:O"), or {"field": name, "type": type} for an exact field name. */
    private static function aes(mixed $aes, string $path): Aes
    {
        $out = [];
        foreach (self::map($aes, $path) as $aesthetic => $mapping) {
            $at = "{$path}.{$aesthetic}";
            $out[$aesthetic] = match (true) {
                is_string($mapping) => $mapping,
                $aesthetic === 'tooltip' && is_bool($mapping) => $mapping,
                $aesthetic === 'tooltip' && is_array($mapping) && array_is_list($mapping) && self::strings($mapping) => $mapping,
                is_array($mapping) && ! array_is_list($mapping) => self::field($mapping, $at),
                default => throw self::error($at, 'must be a field name or {"field": name, "type": type}.'),
            };
        }

        return self::call($path, fn () => Aes::of(...$out));
    }

    /** @param array<string, mixed> $field */
    private static function field(array $field, string $path): Field
    {
        self::only($field, ['field', 'type', 'title'], $path);
        $name = $field['field'] ?? null;
        $type = $field['type'] ?? null;
        $title = $field['title'] ?? null;
        if (! is_string($name) || $name === '') {
            throw self::error("{$path}.field", 'must be a field name.');
        }
        if ($type !== null && ! in_array($type, self::FIELD_TYPES, true)) {
            throw self::error("{$path}.type", 'must be one of '.implode(', ', self::FIELD_TYPES).'.');
        }
        if ($title !== null && ! is_string($title)) {
            throw self::error("{$path}.title", 'must be a string.');
        }

        return new Field($name, $type, $title);
    }

    /** Rows (a list of objects), or columns (an object of equal-length lists). Never a URL. */
    private static function data(mixed $data, string $path): Data
    {
        if (! is_array($data)) {
            throw self::error($path, 'must be a list of rows or an object of columns.');
        }
        if (array_is_list($data)) {
            foreach ($data as $i => $row) {
                if (! is_array($row) || ($row !== [] && array_is_list($row))) {
                    throw self::error("{$path}[{$i}]", 'must be an object of field values.');
                }
                foreach ($row as $field => $value) {
                    self::scalar($value, "{$path}[{$i}].{$field}");
                }
            }
        } else {
            $length = null;
            foreach ($data as $field => $column) {
                if (! is_array($column) || ! array_is_list($column)) {
                    throw self::error("{$path}.{$field}", 'must be a list of values.');
                }
                if ($length !== null && count($column) !== $length) {
                    throw self::error("{$path}.{$field}", "has ".count($column)." values where the other columns have {$length}.");
                }
                $length = count($column);
                foreach ($column as $i => $value) {
                    self::scalar($value, "{$path}.{$field}[{$i}]");
                }
            }
        }

        return Data::from($data);
    }

    // Checks.

    /** A value of plain data: scalars, nulls, and lists or maps of them, with no Vega-Lite reserved keys. */
    private static function plain(mixed $value, string $path): void
    {
        if (is_array($value)) {
            foreach ($value as $key => $item) {
                if (is_string($key) && in_array($key, ['url', 'href', 'expr', 'signal', 'param', 'labelExpr', 'calculate', 'filter'], true)) {
                    throw self::error("{$path}.{$key}", 'is not part of a plot description, which holds no expressions, URLs, or raw Vega-Lite.');
                }
                self::plain($item, "{$path}.{$key}");
            }

            return;
        }
        self::scalar($value, $path);
    }

    /** A map or list keyed by data levels, whose values are scalars, or (for facet labellers) maps of them. */
    private static function levels(mixed $value, string $path): void
    {
        if (! is_array($value)) {
            self::scalar($value, $path);

            return;
        }
        foreach ($value as $key => $item) {
            self::levels($item, "{$path}.{$key}");
        }
    }

    private static function scalar(mixed $value, string $path): void
    {
        if (! ($value === null || is_scalar($value))) {
            throw self::error($path, 'must be a string, number, boolean, or null.');
        }
        if (is_float($value) && ! is_finite($value)) {
            throw self::error($path, 'must be a finite number.');
        }
    }

    /** -INF and INF written as JSON can hold them: "-Inf" and "Inf", as R writes them. */
    private static function infinite(mixed $value): mixed
    {
        return match (true) {
            $value === '-Inf' => -INF,
            $value === 'Inf' => INF,
            is_array($value) => array_map(self::infinite(...), $value),
            default => $value,
        };
    }

    /**
     * @param array<string, mixed> $options
     * @param list<string> $allowed
     */
    private static function only(array $options, array $allowed, string $path): void
    {
        $unknown = array_diff(array_map(strval(...), array_keys($options)), $allowed);
        if ($unknown !== []) {
            throw self::error($path, 'has unknown option '.self::list($unknown).'. Known: '.implode(', ', $allowed).'.');
        }
    }

    /** @return array<string, mixed> */
    private static function map(mixed $value, string $path): array
    {
        if ($value === []) {
            return [];
        }
        if (! is_array($value) || array_is_list($value)) {
            throw self::error($path, 'must be an object.');
        }

        return $value;
    }

    /** @return list<mixed> */
    private static function listOf(mixed $value, string $path): array
    {
        if (! is_array($value) || ! array_is_list($value)) {
            throw self::error($path, 'must be a list.');
        }

        return $value;
    }

    /** @param array<mixed> $values */
    private static function strings(array $values): bool
    {
        return array_filter($values, fn ($v) => ! is_string($v)) === [];
    }

    /** Runs a Plot method, reporting its errors at $path. */
    private static function call(string $path, callable $fn): mixed
    {
        try {
            return $fn();
        } catch (InvalidArgumentException $e) {
            throw self::error($path, $e->getMessage(), $e);
        } catch (\TypeError|\Error $e) {
            if ($e instanceof \TypeError || str_contains($e->getMessage(), 'Unknown named parameter')) {
                throw self::error($path, 'has a value of the wrong type ('.preg_replace('/^.*?: /', '', $e->getMessage()).').', $e);
            }
            throw $e;
        }
    }

    /** @param list<string>|array<string> $names */
    private static function list(array $names): string
    {
        return implode(', ', array_map(fn ($n) => '"'.$n.'"', $names));
    }

    private static function error(string $path, string $message, ?Throwable $previous = null): InvalidArgumentException
    {
        $where = $path === '' ? 'The plot description' : "The plot description's {$path}";

        return new InvalidArgumentException("{$where} {$message}", previous: $previous);
    }
}
