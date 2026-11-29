<?php

declare(strict_types=1);

use Opis\JsonSchema\Validator;
use Phiz\Description;
use Phiz\Field;
use Phiz\Plot;

use function Phiz\aes;

// Each description compiles to the same specification as the plot built with phiz's methods.
$same = [
    'points by group' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'x', 'y' => 'y', 'color' => 'g'], 'layers' => [['geom' => 'point', 'alpha' => 0.6, 'size' => 40]]],
        fn () => Plot::of(sample())->aes(x: 'x', y: 'y', color: 'g')->point(alpha: 0.6, size: 40),
    ],
    'columns as data' => [
        ['phiz' => 1, 'data' => ['x' => [1, 2, 3], 'y' => [2.5, 3.1, 2.2]], 'aes' => ['x' => 'x', 'y' => 'y'], 'layers' => [['geom' => 'line']]],
        fn () => Plot::of(['x' => [1, 2, 3], 'y' => [2.5, 3.1, 2.2]])->aes(x: 'x', y: 'y')->line(),
    ],
    'exact field names and types' => [
        ['phiz' => 1, 'data' => [['Sepal.Length' => 5.1, 'n' => 3], ['Sepal.Length' => 4.9, 'n' => 5]],
            'aes' => ['x' => ['field' => 'Sepal.Length', 'type' => 'quantitative'], 'y' => 'n', 'color' => ['field' => 'n', 'type' => 'ordinal', 'title' => 'Count']],
            'layers' => [['geom' => 'point']]],
        fn () => Plot::of([['Sepal.Length' => 5.1, 'n' => 3], ['Sepal.Length' => 4.9, 'n' => 5]])
            ->aes(x: new Field('Sepal.Length', 'quantitative'), y: 'n', color: new Field('n', 'ordinal', 'Count'))->point(),
    ],
    'layers with their own data and mappings' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'x', 'y' => 'y'], 'layers' => [
            ['geom' => 'point'],
            ['geom' => 'line', 'aes' => ['x' => 'a', 'y' => 'b'], 'data' => [['a' => 1, 'b' => 1], ['a' => 6, 'b' => 6]], 'inheritAes' => false, 'color' => '#888888', 'linetype' => 'dashed'],
            ['geom' => 'ribbon', 'aes' => ['ymin' => 'lo', 'ymax' => 'hi'], 'alpha' => 0.2],
        ]],
        fn () => Plot::of(sample())->aes(x: 'x', y: 'y')->point()
            ->line(aes(x: 'a', y: 'b'), data: [['a' => 1, 'b' => 1], ['a' => 6, 'b' => 6]], inheritAes: false, color: '#888888', linetype: 'dashed')
            ->ribbon(aes(ymin: 'lo', ymax: 'hi'), alpha: 0.2),
    ],
    'stats computed by phiz' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'x', 'y' => 'y'], 'layers' => [['geom' => 'point'], ['geom' => 'smooth', 'method' => 'lm', 'se' => true]]],
        fn () => Plot::of(sample())->aes(x: 'x', y: 'y')->point()->smooth(method: 'lm', se: true),
    ],
    'bars and columns' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'g', 'y' => 'n', 'fill' => 'h'], 'layers' => [['geom' => 'col', 'position' => 'dodge']]],
        fn () => Plot::of(sample())->aes(x: 'g', y: 'n', fill: 'h')->col(position: 'dodge'),
    ],
    'reference lines and annotations' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'x', 'y' => 'y'], 'layers' => [
            ['geom' => 'point'],
            ['geom' => 'hline', 'yintercept' => 3],
            ['geom' => 'annotate', 'annotate' => 'rect', 'xmin' => 2, 'xmax' => 3, 'ymin' => '-Inf', 'ymax' => 'Inf', 'alpha' => 0.1],
            ['geom' => 'annotate', 'annotate' => 'text', 'x' => 4, 'y' => 6, 'label' => 'Peak'],
        ]],
        fn () => Plot::of(sample())->aes(x: 'x', y: 'y')->point()->hline(3)
            ->annotate('rect', xmin: 2, xmax: 3, ymin: -INF, ymax: INF, alpha: 0.1)
            ->annotate('text', x: 4, y: 6, label: 'Peak'),
    ],
    'scales' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'x', 'y' => 'y', 'color' => 'g'], 'layers' => [['geom' => 'point']], 'scales' => [
            'x' => ['type' => 'log', 'breaks' => [1, 2, 5], 'labels' => ['one', 'two', 'five'], 'name' => 'x (log)'],
            'y' => ['domain' => [0, 10], 'format' => '.1f'],
            'fill' => ['scheme' => 'plasma'],
            'colour' => ['values' => ['a' => '#E41A1C', 'b' => '#377EB8', 'c' => '#4DAF4A'], 'name' => 'Group'],
            'shape' => ['guide' => 'none'],
        ]],
        fn () => Plot::of(sample())->aes(x: 'x', y: 'y', color: 'g')->point()
            ->scaleX(type: 'log', breaks: [1, 2, 5], labels: ['one', 'two', 'five'], name: 'x (log)')
            ->scaleY(domain: [0, 10], format: '.1f')
            ->scaleFill(scheme: 'plasma')
            ->scaleColor(values: ['a' => '#E41A1C', 'b' => '#377EB8', 'c' => '#4DAF4A'], name: 'Group')
            ->scaleShape(guide: false),
    ],
    'labels, facets, coordinates, theme, and size' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'x', 'y' => 'y', 'color' => 'g'], 'layers' => [['geom' => 'point']],
            'labels' => ['title' => 'Title', 'subtitle' => 'Subtitle', 'caption' => 'Source', 'x' => 'X axis', 'color' => 'Group'],
            'facet' => ['type' => 'wrap', 'facets' => ['h'], 'ncol' => 2, 'scales' => 'free_y', 'labeller' => ['p' => 'Panel P']],
            'coord' => ['type' => 'cartesian', 'ylim' => [0, 8]],
            'theme' => ['preset' => 'minimal', 'legendPosition' => 'bottom', 'xLabelAngle' => 45],
            'width' => 'container', 'height' => 240, 'description' => 'Points by group', 'tooltip' => ['x', 'y']],
        fn () => Plot::of(sample())->aes(x: 'x', y: 'y', color: 'g')->point()
            ->labs(title: 'Title', subtitle: 'Subtitle', caption: 'Source', x: 'X axis', color: 'Group')
            ->facetWrap('h', ncol: 2, scales: 'free_y', labeller: ['p' => 'Panel P'])
            ->coordCartesian(ylim: [0, 8])
            ->theme('minimal', legendPosition: 'bottom', xLabelAngle: 45)
            ->size('container', 240)->description('Points by group')->tooltip(['x', 'y']),
    ],
    'facet grid and flipped coordinates' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'g', 'y' => 'y'], 'layers' => [['geom' => 'boxplot']],
            'facet' => ['type' => 'grid', 'cols' => 'h', 'labeller' => 'both'], 'coord' => ['flip' => true]],
        fn () => Plot::of(sample())->aes(x: 'g', y: 'y')->boxplot()->facetGrid(cols: 'h', labeller: 'both')->coordFlip(),
    ],
    'facet panels in a given order' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'x', 'y' => 'y'], 'layers' => [['geom' => 'point']],
            'facet' => ['type' => 'wrap', 'facets' => ['h'], 'sort' => ['q', 'p']]],
        fn () => Plot::of(sample())->aes(x: 'x', y: 'y')->point()->facetWrap('h', sort: ['q', 'p']),
    ],
    'facet grid in a given order' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'x', 'y' => 'y'], 'layers' => [['geom' => 'point']],
            'facet' => ['type' => 'grid', 'rows' => 'h', 'cols' => 'g', 'sort' => ['g' => ['c', 'b', 'a']]]],
        fn () => Plot::of(sample())->aes(x: 'x', y: 'y')->point()->facetGrid(rows: 'h', cols: 'g', sort: ['g' => ['c', 'b', 'a']]),
    ],
    'an abline across the panel, with layers that bring their own data' => [
        ['phiz' => 1, 'layers' => [
            ['geom' => 'point', 'data' => ['a' => [1, 2, 3], 'b' => [2, 4, 5]], 'aes' => ['x' => 'a', 'y' => 'b']],
            ['geom' => 'abline', 'intercept' => 1, 'slope' => 1.5, 'linetype' => 'dashed'],
        ]],
        fn () => Plot::of(null)->point(aes(x: 'a', y: 'b'), data: ['a' => [1, 2, 3], 'b' => [2, 4, 5]])->abline(1, 1.5, linetype: 'dashed'),
    ],
    'error bars with caps in data units' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'g', 'y' => 'y', 'ymin' => 'lo', 'ymax' => 'hi'], 'layers' => [['geom' => 'errorbar', 'width' => 0.2]]],
        fn () => Plot::of(sample())->aes(x: 'g', y: 'y', ymin: 'lo', ymax: 'hi')->errorbar(width: 0.2),
    ],
    'binned columns stacked in a given order' => [
        ['phiz' => 1, 'data' => ['lo' => [0, 0, 1, 1], 'hi' => [1, 1, 2, 2], 'n' => [3, 2, 4, 1], 'g' => ['a', 'b', 'a', 'b'], 'k' => [-1, -2, -1, -2]],
            'aes' => ['xmin' => 'lo', 'xmax' => 'hi', 'y' => 'n', 'fill' => 'g', 'order' => 'k'], 'layers' => [['geom' => 'col']]],
        fn () => Plot::of(['lo' => [0, 0, 1, 1], 'hi' => [1, 1, 2, 2], 'n' => [3, 2, 4, 1], 'g' => ['a', 'b', 'a', 'b'], 'k' => [-1, -2, -1, -2]])
            ->aes(xmin: 'lo', xmax: 'hi', y: 'n', fill: 'g', order: 'k')->col(),
    ],
    'fixed coordinates' => [
        ['phiz' => 1, 'data' => sample(), 'aes' => ['x' => 'x', 'y' => 'y'], 'layers' => [['geom' => 'point']], 'coord' => ['type' => 'fixed', 'ratio' => 0.5, 'xlim' => [0, 7]]],
        fn () => Plot::of(sample())->aes(x: 'x', y: 'y')->point()->coordFixed(0.5)->coordCartesian(xlim: [0, 7]),
    ],
];

foreach ($same as $name => [$description, $build]) {
    it("compiles a description the same as the methods: {$name}", function () use ($description, $build) {
        expect(Plot::fromArray($description)->toArray())->toEqual($build()->toArray());
        expect(vegaLiteErrors(Plot::fromArray($description)->toArray()))->toBe([]);
        expect(Plot::fromJson(json_encode($description, JSON_THROW_ON_ERROR | JSON_PRESERVE_ZERO_FRACTION))->toArray())->toEqual($build()->toArray());
    });

    it("matches the published schema: {$name}", function () use ($description) {
        $result = (new Validator)->validate(json_decode(json_encode($description, JSON_PRESERVE_ZERO_FRACTION)), file_get_contents(dirname(__DIR__, 2).'/schema/plot-description.schema.json'));
        expect($result->isValid())->toBeTrue(json_encode($result->error()?->info()));
    });
}

// Anything that is not plain data is refused, with where it was.
$refused = [
    'no version' => [['data' => sample()], "phiz must be 1"],
    'a later version' => [['phiz' => 2], 'phiz must be 1'],
    'an unknown top-level key' => [['phiz' => 1, 'raw' => ['autosize' => 'fit']], 'has unknown key "raw"'],
    'top-level transforms' => [['phiz' => 1, 'transform' => [['filter' => 'true']]], 'has unknown key "transform"'],
    'an unknown geom' => [['phiz' => 1, 'layers' => [['geom' => 'curve']]], 'layers[0].geom must be one of'],
    'the generic geom method' => [['phiz' => 1, 'layers' => [['geom' => 'geom']]], 'layers[0].geom must be one of'],
    'a filter expression' => [['phiz' => 1, 'layers' => [['geom' => 'point', 'filter' => 'datum.y > 2']]], 'layers[0].filter is not part of a plot description'],
    'an unknown mark property' => [['phiz' => 1, 'layers' => [['geom' => 'point', 'href' => 'https://example.com']]], 'layers[0].href is not an option of point'],
    'a URL inside an option' => [['phiz' => 1, 'layers' => [['geom' => 'point', 'jitter' => ['url' => 'x']]]], 'layers[0].jitter.url is not part'],
    'a signal for a scale range' => [['phiz' => 1, 'scales' => ['x' => ['range' => ['signal' => 'width']]]], 'scales.x.range.signal is not part'],
    'a label expression' => [['phiz' => 1, 'scales' => ['x' => ['labels' => 'datum.value + 1']]], 'scales.x.labels must be a list'],
    'raw guide properties' => [['phiz' => 1, 'scales' => ['x' => ['guide' => ['labelExpr' => 'x']]]], 'scales.x.guide must be false or "none"'],
    'an unknown scale option' => [['phiz' => 1, 'scales' => ['x' => ['signal' => 'x']]], 'scales.x has unknown option "signal"'],
    'raw theme config' => [['phiz' => 1, 'theme' => ['config' => ['axis' => []]]], 'theme has unknown option "config"'],
    'raw facet headers' => [['phiz' => 1, 'facet' => ['type' => 'wrap', 'facets' => ['h'], 'header' => ['labelExpr' => 'x']]], 'facet has unknown option "header"'],
    'a raw channel definition' => [['phiz' => 1, 'aes' => ['x' => ['field' => 'x', 'condition' => ['test' => 'true']]]], 'aes.x has unknown option "condition"'],
    'an aggregate written as a field' => [['phiz' => 1, 'aes' => ['x' => ['field' => 'x', 'type' => 'geojson']]], 'aes.x.type must be one of'],
    'data from a URL' => [['phiz' => 1, 'data' => ['url' => 'https://example.com/data.json']], 'data.url must be a list of values'],
    'nested values in rows' => [['phiz' => 1, 'data' => [['x' => ['signal' => 'width']]]], 'data[0].x must be a string'],
    'a wrong type' => [['phiz' => 1, 'layers' => [['geom' => 'histogram', 'bins' => 'many']]], 'layers[0] has a value of the wrong type'],
    'an option of another geom' => [['phiz' => 1, 'layers' => [['geom' => 'point', 'method' => 'lm']]], 'layers[0].method is not an option of point'],
    'an unknown aesthetic' => [['phiz' => 1, 'aes' => ['colour2' => 'g']], "Unknown aesthetic 'colour2'"],
];

foreach ($refused as $name => [$description, $message]) {
    it("refuses {$name}", function () use ($description, $message) {
        expect(fn () => Plot::fromArray($description))->toThrow(InvalidArgumentException::class, $message);
    });
}

it('refuses JSON that is not an object', function () {
    expect(fn () => Plot::fromJson('[1, 2]'))->toThrow(InvalidArgumentException::class, 'is a JSON object');
    expect(fn () => Plot::fromJson('{'))->toThrow(InvalidArgumentException::class, 'is not valid JSON');
});

it('lets data hold any level names, including Vega-Lite keywords', function () {
    $rows = [['g' => 'url', 'y' => 1], ['g' => 'signal', 'y' => 2]];
    $plot = Plot::fromArray(['phiz' => 1, 'data' => $rows, 'aes' => ['x' => 'g', 'y' => 'y', 'fill' => 'g'], 'layers' => [['geom' => 'col']],
        'scales' => ['fill' => ['values' => ['url' => '#111111', 'signal' => '#222222']]], 'facet' => ['type' => 'wrap', 'facets' => ['g'], 'labeller' => ['url' => 'URL']]]);

    expect($plot->toArray())->toEqual(Plot::of($rows)->aes(x: 'g', y: 'y', fill: 'g')->col()
        ->scaleFill(values: ['url' => '#111111', 'signal' => '#222222'])->facetWrap('g', labeller: ['url' => 'URL'])->toArray());
});

it('names every geom a description can draw after a Plot method', function () {
    foreach (Description::GEOMS as $geom) {
        expect(method_exists(Plot::class, $geom))->toBeTrue($geom);
    }
});

it('puts the first level of a discrete y axis at the bottom, as ggplot2 does', function () {
    $rows = [['g' => 'a', 'n' => 1], ['g' => 'b', 'n' => 2]];
    expect(Plot::of($rows)->aes(x: 'n', y: 'g')->col()->toArray()['encoding']['y']['scale'])->toBe(['reverse' => true]);
    // A discrete x turned by coordFlip() lands on y.
    expect(Plot::of($rows)->aes(x: 'g', y: 'n')->col()->coordFlip()->toArray()['encoding']['y']['scale'])->toBe(['reverse' => true]);
    expect(Plot::of($rows)->aes(x: 'g', y: 'n')->col()->toArray()['encoding']['x'])->not->toHaveKey('scale');
    // A reversal the plot asks for itself is kept.
    expect(Plot::of($rows)->aes(x: 'n', y: 'g')->col()->scaleY(reverse: false)->toArray()['encoding']['y']['scale'])->toBe(['reverse' => false]);
});

it('draws an abline without an x field across the panel, clipped, in every facet', function () {
    $plot = Plot::fromArray(['phiz' => 1, 'layers' => [
        ['geom' => 'point', 'data' => ['a' => [1, 2], 'b' => [2, 4], 'f' => ['p', 'q']], 'aes' => ['x' => 'a', 'y' => 'b']],
        ['geom' => 'abline', 'intercept' => 0, 'slope' => 2],
    ]]);
    $rule = $plot->toArray()['layer'][1];
    expect($rule['mark']['clip'])->toBeTrue()
        ->and($rule['encoding']['x'])->toBe(['value' => 0])
        ->and($rule['encoding']['x2'])->toBe(['value' => ['expr' => 'width']])
        ->and($rule['encoding']['y2'])->toBe(['value' => ['expr' => "scale('y', 0 + 2 * invert('x', width))"]]);

    $faceted = $plot->facetWrap('f')->toArray();
    expect(json_encode($faceted['spec']['layer'][1]['encoding']))->toContain('child_width');
    expect(vegaLiteErrors($faceted))->toBe([]);
});

it('sizes error bar caps from the scale: a fraction of a level, or data units on a numeric axis', function () {
    $discrete = Plot::of(sample())->aes(x: 'g', y: 'y', ymin: 'lo', ymax: 'hi')->errorbar(width: 0.2)->toArray();
    expect($discrete['layer'][1]['mark']['size'])->toBe(['expr' => "0.2 * width / max(1, length(domain('x')))"])
        ->and($discrete['layer'][1]['mark']['orient'])->toBe('horizontal');
    $numeric = Plot::of(sample())->aes(x: 'x', y: 'y', ymin: 'lo', ymax: 'hi')->errorbar(width: 0.5)->toArray();
    expect($numeric['layer'][1]['mark']['size'])->toBe(['expr' => "abs(scale('x', 0.5) - scale('x', 0))"]);
    expect(vegaLiteErrors($numeric))->toBe([]);
});

it('refuses a facet sort it cannot place', function () {
    expect(fn () => Plot::of(sample())->point()->facetWrap(['g', 'h'], sort: ['a']))->toThrow(InvalidArgumentException::class, 'one facet field');
    expect(fn () => Plot::of(sample())->point()->facetGrid(rows: 'h', sort: ['g' => ['a']]))->toThrow(InvalidArgumentException::class, 'not a facet field');
});

it('draws an edge-to-edge annotation in every facet when the layers carry their own data, as R writes them', function () {
    $plot = Plot::fromArray(['phiz' => 1, 'facet' => ['type' => 'wrap', 'facets' => ['f']], 'layers' => [
        ['geom' => 'annotate', 'annotate' => 'rect', 'xmin' => '-Inf', 'xmax' => 'Inf', 'ymin' => -1, 'ymax' => 1, 'fill' => '#E5E5E5'],
        ['geom' => 'line', 'data' => ['a' => [1, 2, 1, 2, 1, 2], 'b' => [0, 1, 1, 0, 2, 2], 'f' => ['p', 'p', 'q', 'q', 'r', 'r']], 'aes' => ['x' => 'a', 'y' => 'b']],
    ]]);
    $spec = $plot->toArray();
    $band = $spec['spec']['layer'][0];
    expect($band['data']['values'])->toHaveCount(1)
        ->and($band)->not->toHaveKey('transform')
        ->and($spec['spec']['layer'][1]['transform'][0]['filter'])->toBe('datum.__layer === 1');
    // Three panels, counted from the layer's rows: the plot itself has none.
    expect($spec['columns'])->toBe(2);
    expect(vegaLiteErrors($spec))->toBe([]);
});
