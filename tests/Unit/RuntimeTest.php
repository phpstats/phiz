<?php

declare(strict_types=1);

use Phiz\Assets;
use Phiz\Plot;

/*
 * phiz's browser runtime, resources/js/phiz.js. Its own tests (tests/js/runtime.test.mjs) run under Node's test runner;
 * these run them, and check that the specs phiz compiles are ones the runtime fits and recolors. Node 18 or later is
 * needed; without it these tests are skipped.
 */

function runtimeNode(): ?string
{
    static $node = false;
    if ($node === false) {
        $path = trim((string) shell_exec('command -v node 2>/dev/null'));
        $version = $path === '' ? '' : trim((string) shell_exec(escapeshellarg($path).' --version 2>/dev/null'));
        $node = preg_match('/^v(\d+)/', $version, $m) === 1 && (int) $m[1] >= 18 ? $path : null;
    }

    return $node;
}

/** What the runtime makes of a compiled spec at a container width. */
function runtimeProbe(array $spec, int $width = 688, string $background = ''): array
{
    $process = proc_open([runtimeNode(), dirname(__DIR__).'/js/probe.mjs', (string) $width, $background], [['pipe', 'r'], ['pipe', 'w'], ['pipe', 'w']], $pipes);
    fwrite($pipes[0], json_encode($spec, JSON_UNESCAPED_SLASHES));
    fclose($pipes[0]);
    $out = stream_get_contents($pipes[1]);
    $err = stream_get_contents($pipes[2]);
    expect(proc_close($process))->toBe(0, $err);

    return json_decode($out, true);
}

/** A faceted plot with an edge-to-edge grey90 band, black text, and a caption, as R's plot descriptions write it. */
function bandedFacet(): Plot
{
    return Plot::fromArray([
        'phiz' => 1,
        'layers' => [
            ['geom' => 'annotate', 'annotate' => 'rect', 'xmin' => '-Inf', 'xmax' => 'Inf', 'ymin' => 15, 'ymax' => 25, 'fill' => '#E5E5E5'],
            ['geom' => 'annotate', 'annotate' => 'text', 'x' => 3, 'y' => 30, 'label' => 'Band', 'colour' => 'black'],
            ['geom' => 'point', 'aes' => ['x' => ['field' => 'wt', 'type' => 'quantitative'], 'y' => ['field' => 'mpg', 'type' => 'quantitative']],
                'data' => ['wt' => [2.6, 2.9, 3.2, 3.4, 3.6, 4.1], 'mpg' => [21, 22.8, 21.4, 18.7, 18.1, 14.3], 'cyl' => [4, 4, 6, 6, 8, 8]]],
        ],
        'labels' => ['title' => 'Fuel economy by weight', 'caption' => 'Grey band: 15 to 25 mpg.'],
        'facet' => ['type' => 'wrap', 'facets' => ['cyl'], 'ncol' => 3],
    ]);
}

beforeEach(function () {
    if (runtimeNode() === null) {
        $this->markTestSkipped('Node 18 or later is not installed.');
    }
});

it('passes the runtime\'s own tests', function () {
    exec(escapeshellarg(runtimeNode()).' --test '.escapeshellarg(dirname(__DIR__).'/js/runtime.test.mjs').' 2>&1', $output, $status);
    expect($status)->toBe(0, implode("\n", $output));
});

it('fits a compiled facet with a caption to its container', function () {
    $probe = runtimeProbe(bandedFacet()->toArray(), 688);
    expect($probe['layout'])->toBe(['wrap' => true, 'columns' => 3, 'count' => 3, 'spacing' => 20])
        ->and($probe['plan'])->toBe(['columns' => 3, 'panel' => 192, 'height' => 173])
        ->and($probe['fitted']['vconcat'][0]['spec']['width'])->toBe(192)
        ->and($probe['fitted']['vconcat'][0]['spec']['height'])->toBe(173)
        ->and(vegaLiteErrors($probe['fitted']))->toBe([]);
});

it('drops a compiled facet to fewer columns on a narrow container', function () {
    expect(runtimeProbe(bandedFacet()->toArray(), 340)['plan']['columns'])->toBe(2)
        ->and(runtimeProbe(bandedFacet()->toArray(), 200)['plan'])->toBe(['columns' => 1, 'panel' => 130, 'height' => 140]);
});

it('keeps a facet whose panels have a set width', function () {
    $spec = bandedFacet()->width(250)->toArray();
    expect(runtimeProbe($spec)['layout'])->toBeNull();
});

it('draws a compiled grey band and black text in the dark text color on a dark page', function () {
    $spec = bandedFacet()->toArray();
    $dark = runtimeProbe($spec)['dark'];
    $marks = array_map(fn ($layer) => $layer['mark'], $dark['vconcat'][0]['spec']['layer']);
    $rect = array_values(array_filter($marks, fn ($m) => $m['type'] === 'rect'))[0];
    $text = array_values(array_filter($marks, fn ($m) => $m['type'] === 'text'))[0];
    expect($rect['fill'])->toBe('rgba(228, 228, 231, 0.102)')
        ->and($text['color'] ?? $text['fill'] ?? null)->toBe('rgba(228, 228, 231, 1)')
        ->and($dark['usermeta'])->toBe($spec['usermeta']);
});

it('mixes compiled greys from a dark page background toward the dark text color', function () {
    $dark = runtimeProbe(bandedFacet()->toArray(), 688, 'rgb(24, 24, 27)')['dark'];
    $marks = array_map(fn ($layer) => $layer['mark'], $dark['vconcat'][0]['spec']['layer']);
    $rect = array_values(array_filter($marks, fn ($m) => $m['type'] === 'rect'))[0];
    $text = array_values(array_filter($marks, fn ($m) => $m['type'] === 'text'))[0];
    expect($rect['fill'])->toBe('rgba(45, 45, 48, 1)')
        ->and($text['color'] ?? $text['fill'] ?? null)->toBe('rgba(228, 228, 231, 1)');
});

it('keeps a compiled rose chart\'s white separators as gaps in the page background', function () {
    $pie = Plot::of([['g' => 'a', 'n' => 3], ['g' => 'b', 'n' => 5], ['g' => 'c', 'n' => 2]])->aes(x: 'g', y: 'n', fill: 'g')->col()->coordPolar();
    $spec = $pie->toArray();
    expect($spec['mark']['stroke'])->toBe('#FFFFFF');
    $dark = runtimeProbe($spec, 688, 'rgb(24, 24, 27)')['dark'];
    expect($dark['mark']['stroke'])->toBe('rgba(24, 24, 27, 1)')
        ->and(runtimeProbe($spec)['dark']['mark']['stroke'])->toBe('rgba(228, 228, 231, 0)');
});

it('ships the fit and the dark greys in the inline script', function () {
    $script = Assets::loader();
    expect($script)->toContain('function facetLayout(')->toContain('function darkLiteralColors(');
});
