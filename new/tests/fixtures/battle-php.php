<?php

// Spusť z kořene: php new/tests/fixtures/battle-php.php > new/tests/fixtures/battle-php.json
// Battle.php zůstává beze změny. Namespace umožní zopakovat stejnou sérii losování v TS.
namespace BattleFixture;

function random_int(int $min, int $max): int
{
    global $draws, $cursor;
    $value = $draws[$cursor++] ?? 37123;
    if ($value < $min || $value > $max) {
        throw new \RuntimeException("Draw $value outside $min–$max");
    }
    return $value;
}

$source = file_get_contents(__DIR__ . '/../../../inc/classes/Battle.php');
eval('namespace BattleFixture;' . substr($source, strlen('<?php')));

$units = [
    'infantry' => ['attack' => 17, 'shield' => 3, 'health' => 23],
    'tank' => ['attack' => 31, 'shield' => 19, 'health' => 44],
    'carrier' => ['attack' => 4, 'shield' => 7, 'health' => 16],
];

$scenarios = [
    ['mixed with attack advantage', ['infantry' => 4, 'tank' => 2], ['tank' => 2, 'carrier' => 3], -12, [48000, 76000, 25000]],
    ['defender wins', ['carrier' => 1], ['tank' => 3], 12, []],
    ['attacker wins', ['tank' => 3], ['carrier' => 1], -10, []],
    ['both sides fall', ['infantry' => 2], ['infantry' => 2], 1, []],
    ['five rounds with defense bonus', ['carrier' => 3], ['carrier' => 3], 2, []],
    ['empty defender', ['carrier' => 3], [], 1, []],
    ['zero luck draw and boundary', ['infantry' => 3], ['tank' => 1], 0, [0, 100000]],
    ['rollback after boundary draw', ['tank' => 3], ['carrier' => 3], -10, [37123, 100000]],
];

$output = [];
foreach ($scenarios as [$name, $side1, $side2, $luck, $draws]) {
    $cursor = 0;
    $battle = new Battle();
    foreach ($units as $type => $unit) {
        $battle->defineUnit($type, $unit['attack'], $unit['shield'], $unit['health']);
    }
    $battle->setSides([$side1, $side2], 101, 202);
    $battle->fight($luck);
    $result = $battle->getResult();
    foreach ($result['log'] as &$round) {
        $round['side1'] = (object) $round['side1'];
        $round['side2'] = (object) $round['side2'];
    }
    unset($round);
    $output[] = compact('name', 'luck', 'draws', 'result') + [
        'side1' => (object) $side1, 'side2' => (object) $side2, 'usedDraws' => $cursor,
    ];
}

echo json_encode(compact('units', 'output'), JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR), "\n";
