<?php
// Runs rules.php for tests/php.test.ts: JSON list of [function, args] on stdin, JSON list of results on stdout.
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit;
require __DIR__ . '/../../server/api/lib/rules.php';
$out = [];
foreach (json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR) as [$fn, $args]) {
    try {
        $out[] = ['value' => $fn(...$args)];
    } catch (UserError $e) {
        $out[] = ['error' => $e->getMessage()];
    }
}
echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
