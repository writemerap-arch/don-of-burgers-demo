<?php
/**
 * The order rules, server side. A line-by-line twin of src/shop/pricing.ts and src/shop/orders.ts:
 * the browser shows the bill, this decides it. tests/php.test.ts runs both on the same orders,
 * so change them together.
 *
 * Money is whole rupees. Data is decoded JSON (associative arrays).
 */
declare(strict_types=1);

/** a message meant for the person using the site */
class UserError extends Exception {}

const MAX_QTY = 50;
const MAX_LINES = 30;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function str(mixed $v): string
{
    return is_string($v) || is_int($v) || is_float($v) ? (string) $v : '';
}
function trim_u(mixed $v): string
{
    return preg_replace('/^[\s\p{Z}\x{FEFF}]+|[\s\p{Z}\x{FEFF}]+$/u', '', str($v)) ?? '';
}
function cut(mixed $v, int $n): string
{
    return mb_substr(trim_u($v), 0, $n);
}
function low(string $s): string
{
    return mb_strtolower($s, 'UTF-8');
}
/** whole number from anything the browser sends; 0 when it isn't one */
function whole(mixed $v): int
{
    return is_numeric($v) && abs((float) $v) < 1e9 ? (int) floor((float) $v) : 0;
}
function arr(mixed $v): array
{
    return is_array($v) ? $v : [];
}
function find(array $list, callable $f): mixed
{
    foreach ($list as $x) {
        if ($f($x)) return $x;
    }
    return null;
}

/* ---------------- phone, clock, hours ---------------- */

/** Pakistani mobile → '03XXXXXXXXX', or '' when it isn't one */
function normalize_phone(mixed $raw): string
{
    $d = preg_replace('/[^0-9]/', '', str($raw));
    if (str_starts_with($d, '0092')) $d = substr($d, 2);
    if (str_starts_with($d, '920') && strlen($d) === 13) $d = substr($d, 2);
    if (str_starts_with($d, '92') && strlen($d) === 12) $d = '0' . substr($d, 2);
    if (strlen($d) === 10 && $d[0] === '3') $d = '0' . $d;
    return preg_match('/^03[0-9]{9}$/D', $d) ? $d : '';
}

/** '1:00 PM' → minutes after midnight, or null */
function parse_clock(mixed $s): ?int
{
    if (!preg_match('/^([0-9]{1,2})(?::([0-9]{2}))?\s*(AM|PM)?$/iD', trim_u($s), $m)) return null;
    $ap = strtoupper($m[3] ?? '');
    $h = $ap === '' ? (int) $m[1] : (int) $m[1] % 12 + ($ap === 'PM' ? 12 : 0);
    return $h * 60 + (int) ($m[2] ?? 0);
}

/** day of week (0 = Sunday), minutes after midnight and the date where the restaurant is */
function local_now(string $tz, int $ms): array
{
    try {
        $zone = new DateTimeZone($tz ?: 'Asia/Karachi');
    } catch (Exception) {
        $zone = new DateTimeZone('Asia/Karachi');
    }
    $d = (new DateTimeImmutable('@' . intdiv($ms, 1000)))->setTimezone($zone);
    return ['dow' => (int) $d->format('w'), 'mins' => (int) $d->format('G') * 60 + (int) $d->format('i'), 'date' => $d->format('Y-m-d')];
}

function store_state(array $store, int $ms): array
{
    if (($store['status'] ?? '') === 'closed') return ['open' => false, 'message' => 'Not taking orders right now'];
    if (empty($store['useHours']) || !arr($store['hours'] ?? null)) return ['open' => true, 'message' => ''];
    ['dow' => $dow, 'mins' => $mins] = local_now(str($store['timezone'] ?? ''), $ms);
    $win = function (int $d) use ($store): ?array {
        $h = find($store['hours'], fn($h) => ($h['day'] ?? '') === DAYS[($d + 7) % 7]);
        if (!$h) return null;
        $o = parse_clock($h['open'] ?? '');
        $c = parse_clock($h['close'] ?? '');
        if ($o === null || $c === null) return null;
        if ($c <= $o) $c += 1440; // closes after midnight
        return ['o' => $o, 'c' => $c, 'label' => $h['open']];
    };
    $today = $win($dow);
    $yesterday = $win($dow - 1);
    if ($today && $mins >= $today['o'] && $mins < $today['c']) return ['open' => true, 'message' => ''];
    if ($yesterday && $mins + 1440 < $yesterday['c']) return ['open' => true, 'message' => ''];
    if ($today && $mins < $today['o']) return ['open' => false, 'message' => "Opens today at {$today['label']}"];
    for ($i = 1; $i <= 7; $i++) {
        if ($w = $win($dow + $i)) {
            return ['open' => false, 'message' => 'Opens ' . ($i === 1 ? 'tomorrow' : DAYS[($dow + $i) % 7]) . " at {$w['label']}"];
        }
    }
    return ['open' => false, 'message' => 'Closed'];
}

/* ---------------- pricing ---------------- */

/** @return array{ok: bool, why?: string, item?: array} */
function orderable(array $catalog, string $id): array
{
    foreach (arr($catalog['categories'] ?? null) as $cat) {
        foreach (arr($cat['items'] ?? null) as $it) {
            if (($it['id'] ?? null) !== $id) continue;
            if (!empty($it['hidden']) || !empty($cat['hidden'])) return ['ok' => false, 'why' => 'is no longer on the menu', 'item' => $it];
            if (!empty($it['soldOut'])) return ['ok' => false, 'why' => 'is sold out right now', 'item' => $it];
            return ['ok' => true, 'item' => $it];
        }
    }
    return ['ok' => false, 'why' => 'is no longer on the menu'];
}

function check_selection(array $catalog, array $item, array $opts): array
{
    $groups = [];
    foreach (arr($item['groups'] ?? null) as $gid) {
        if ($g = find(arr($catalog['groups'] ?? null), fn($x) => $x['id'] === $gid)) $groups[] = $g;
    }
    $mods = $errors = $counts = [];
    foreach ($opts as $key => $raw) {
        $qty = whole($raw);
        if ($qty <= 0) continue;
        [$gid, $oid] = array_pad(explode(':', (string) $key), 2, '');
        $g = find($groups, fn($x) => $x['id'] === $gid);
        $o = $g ? find($g['options'], fn($x) => $x['id'] === $oid) : null;
        if (!$g || !$o) {
            $errors[] = "An option on {$item['name']} is no longer available";
            continue;
        }
        if (!empty($o['soldOut'])) {
            $errors[] = "{$o['name']} is sold out";
            continue;
        }
        $max = $o['max'] ?? 1;
        if ($qty > $max) $errors[] = "{$item['name']}: at most $max × {$o['name']}";
        $counts[$gid] = ($counts[$gid] ?? 0) + $qty;
        $mods[] = ['group' => $g['id'], 'id' => $o['id'], 'name' => $o['name'], 'price' => $o['price'], 'qty' => $qty];
    }
    foreach ($groups as $g) {
        $n = $counts[$g['id']] ?? 0;
        if ($n < $g['min']) {
            $errors[] = "{$item['name']}: " . ($g['min'] === 1 ? 'choose ' . low($g['name']) : "choose at least {$g['min']}");
        } elseif ($n > $g['max']) {
            $errors[] = "{$item['name']}: up to {$g['max']} " . low($g['name']);
        }
    }
    // the menu's order (group, then option) on tickets and receipts
    $rank = [];
    foreach ($groups as $gi => $g) {
        foreach ($g['options'] as $oi => $o) $rank[$g['id'] . ':' . $o['id']] ??= $gi * 1000 + $oi;
    }
    usort($mods, fn($a, $b) => $rank["{$a['group']}:{$a['id']}"] <=> $rank["{$b['group']}:{$b['id']}"]);
    return ['mods' => $mods, 'extra' => array_sum(array_map(fn($m) => $m['price'] * $m['qty'], $mods)), 'errors' => $errors];
}

function price_line(array $catalog, array $line): array
{
    $qty = min(MAX_QTY, max(1, whole($line['qty'] ?? 1)));
    $id = str($line['itemId'] ?? '');
    $can = orderable($catalog, $id);
    $note = cut($line['note'] ?? '', 140);
    $base = ['key' => mb_substr(str($line['key'] ?? ''), 0, 400), 'itemId' => $id, 'qty' => $qty] + ($note !== '' ? ['note' => $note] : []);
    if (!isset($can['item'])) return $base + ['name' => 'Unknown item', 'unit' => 0, 'total' => 0, 'mods' => [], 'error' => "This item {$can['why']}"];
    $sel = check_selection($catalog, $can['item'], arr($line['opts'] ?? null));
    $unit = $can['item']['price'] + $sel['extra'];
    $err = $can['ok'] ? ($sel['errors'][0] ?? null) : "{$can['item']['name']} {$can['why']}";
    return $base + ['name' => $can['item']['name'], 'unit' => $unit, 'total' => $unit * $qty, 'mods' => $sel['mods']] + ($err !== null ? ['error' => $err] : []);
}

/** @return array{0: int, 1: ?string} discount and error */
function coupon_discount(?array $cp, int $subtotal, string $today): array
{
    if (!$cp) return [0, 'That code isn’t valid'];
    if (empty($cp['active'])) return [0, 'That code isn’t active'];
    if (!empty($cp['from']) && $today < $cp['from']) return [0, 'That code isn’t active yet'];
    if (!empty($cp['to']) && $today > $cp['to']) return [0, 'That code has expired'];
    if (($cp['maxUses'] ?? 0) > 0 && ($cp['used'] ?? 0) >= $cp['maxUses']) return [0, 'That code has been used up'];
    if ($subtotal < ($cp['minSubtotal'] ?? 0)) return [0, 'Spend ' . number_format($cp['minSubtotal']) . ' or more to use this code'];
    $percent = $cp['kind'] === 'percent';
    $d = $percent ? (int) floor($subtotal * $cp['value'] / 100) : (int) $cp['value'];
    if ($percent && ($cp['cap'] ?? 0) > 0) $d = min($d, $cp['cap']);
    return [max(0, min($d, $subtotal)), null];
}

function price_cart(array $catalog, array $store, array $lines, string $type, ?array $zone, string $code, ?array $coupon, string $today): array
{
    $lines = array_map(fn($l) => price_line($catalog, arr($l)), $lines);
    $subtotal = 0;
    $errors = [];
    foreach ($lines as $l) {
        if (isset($l['error'])) $errors[] = $l['error'];
        else $subtotal += $l['total'];
    }
    [$discount, $couponError] = $code !== '' ? coupon_discount($coupon, $subtotal, $today) : [0, null];
    $delivery = 0;
    if ($type === 'delivery') {
        if (empty($store['orderTypes']['delivery'])) $errors[] = 'Delivery is off right now. Choose pickup';
        if ($zone) {
            $over = $store['freeDeliveryOver'] ?? 0;
            $delivery = $over > 0 && $subtotal >= $over ? 0 : $zone['fee'];
            if ($subtotal < $zone['minOrder']) $errors[] = "Minimum order for {$zone['name']} is " . number_format($zone['minOrder']);
        }
    } elseif (empty($store['orderTypes']['pickup'])) {
        $errors[] = 'Pickup is off right now. Choose delivery';
    }
    $rate = $store['tax']['rate'] ?? 0;
    $tax = $rate > 0 && empty($store['tax']['inclusive']) ? (int) floor(($subtotal - $discount) * $rate / 100 + 0.5) : 0;
    if (!$lines) $errors[] = 'Your order is empty';
    return compact('lines', 'subtotal', 'discount', 'delivery', 'tax', 'errors', 'couponError') + ['total' => $subtotal - $discount + $delivery + $tax];
}

/* ---------------- placing an order ---------------- */

function iso(int $ms): string
{
    return gmdate('Y-m-d\TH:i:s', intdiv($ms, 1000)) . sprintf('.%03dZ', $ms % 1000);
}

/** @return array{ok: bool, errors?: string[], order?: array, couponUsed?: string} */
function build_order(array $catalog, array $store, array $priv, array $req, int $ms, int $no, string $id, string $token): array
{
    $st = store_state($store, $ms);
    if (!$st['open']) return ['ok' => false, 'errors' => [trim_u("Sorry, we’re closed. {$st['message']}")]];
    $cust = arr($req['customer'] ?? null);
    $errors = [];
    $name = cut($cust['name'] ?? '', 60);
    $phone = normalize_phone($cust['phone'] ?? '');
    if ($name === '') $errors[] = 'Add your name';
    if ($phone === '') $errors[] = 'Add a mobile number like 0300 1234567';
    if ($phone !== '' && in_array($phone, array_map('normalize_phone', arr($priv['blockedPhones'] ?? null)), true)) {
        return ['ok' => false, 'errors' => ['We couldn’t take this order online. Please call us to order.']];
    }
    $lines = array_values(arr($req['lines'] ?? null));
    if (!$lines) $errors[] = 'Your order is empty';
    if (count($lines) > MAX_LINES) $errors[] = 'At most ' . MAX_LINES . ' different items per order';

    $type = ($req['type'] ?? '') === 'pickup' ? 'pickup' : 'delivery';
    $zone = null;
    $address = cut($cust['address'] ?? '', 240);
    if ($type === 'delivery') {
        $zone = find(arr($store['zones'] ?? null), fn($z) => $z['id'] === ($cust['zoneId'] ?? null));
        if (!$zone) $errors[] = 'Choose your area';
        if (mb_strlen($address) < 5) $errors[] = 'Add your delivery address';
    }
    $method = ($req['payment'] ?? '') === 'wallet' ? 'wallet' : 'cod';
    $pay = $store['payments'];
    if ($method === 'cod' && empty($pay['cod'])) $errors[] = 'Cash payment is off. Choose another way to pay';
    if ($method === 'wallet' && (empty($pay['wallet']) || empty($pay['accounts']))) $errors[] = 'Online payment is off. Choose cash';

    $code = mb_strtoupper(trim_u($req['coupon'] ?? ''), 'UTF-8');
    $coupon = $code !== '' ? find(arr($priv['coupons'] ?? null), fn($c) => mb_strtoupper($c['code'], 'UTF-8') === $code) : null;
    $q = price_cart($catalog, $store, array_slice($lines, 0, 200), $type, $zone, $code, $coupon, local_now(str($store['timezone'] ?? ''), $ms)['date']);
    foreach ($q['errors'] as $e) if (!in_array($e, $errors, true)) $errors[] = $e;
    if ($q['couponError'] !== null) $errors[] = $q['couponError'];
    if ($errors) return ['ok' => false, 'errors' => $errors];

    $at = iso($ms);
    $first = $method === 'wallet' ? 'awaiting_payment' : 'new';
    $landmark = cut($cust['landmark'] ?? '', 120);
    $note = cut($req['note'] ?? '', 300);
    $order = [
        'id' => $id, 'no' => $no, 'token' => $token, 'createdAt' => $at, 'updatedAt' => $at, 'type' => $type,
        'customer' => ['name' => $name, 'phone' => $phone]
            + ($zone ? ['zoneId' => $zone['id'], 'zone' => $zone['name'], 'address' => $address] + ($landmark !== '' ? ['landmark' => $landmark] : []) : []),
    ] + ($note !== '' ? ['note' => $note] : []) + [
        'lines' => $q['lines'],
        'pricing' => ['subtotal' => $q['subtotal'], 'discount' => $q['discount'], 'delivery' => $q['delivery'], 'tax' => $q['tax'], 'total' => $q['total']]
            + ($q['discount'] ? ['coupon' => $code] : []),
        'payment' => ['method' => $method, 'status' => $method === 'wallet' ? 'awaiting' : 'cod'],
        'status' => $first,
        'events' => [['at' => $at, 'status' => $first, 'by' => 'customer']],
    ];
    return ['ok' => true, 'order' => $order] + ($q['discount'] ? ['couponUsed' => $code] : []);
}

/* ---------------- what staff (and the customer) can do ---------------- */

function status_label(array $o): string
{
    return match ($o['status']) {
        'awaiting_payment' => match ($o['payment']['status']) { 'claimed' => 'Checking payment', 'rejected' => 'Payment not found', default => 'Waiting for payment' },
        'new' => 'Received',
        'preparing' => 'Preparing',
        'ready' => $o['type'] === 'pickup' ? 'Ready for pickup' : 'Ready',
        'out' => 'On the way',
        'delivered' => 'Delivered',
        'picked_up' => 'Picked up',
        default => 'Cancelled',
    };
}

/** $role: 'customer', 'system' or a staff role */
function allowed(string $kind, string $role): bool
{
    if ($role === 'customer') return $kind === 'claim';
    if ($role === 'system') return $kind === 'expire';
    if (in_array($kind, ['claim', 'expire'], true)) return false;
    if (in_array($kind, ['verify', 'reject', 'cancel'], true)) return in_array($role, ['owner', 'manager'], true);
    return in_array($role, ['owner', 'manager', 'kitchen'], true);
}

/** applies an action to an order and returns it, or throws UserError */
function apply_action(array $o, array $a, string $role, string $by, int $ms): array
{
    $kind = str($a['kind'] ?? '');
    if (!allowed($kind, $role)) throw new UserError('Your role can’t do that. Ask a manager.');
    $at = iso($ms);
    $need = function (string ...$from) use (&$o) {
        if (!in_array($o['status'], $from, true)) throw new UserError('This order is already ' . low(status_label($o)) . '.');
    };
    $log = function (string $status, ?string $note = null) use (&$o, $at, $by) {
        $o['events'][] = ['at' => $at, 'status' => $status, 'by' => $by] + ($note !== null && $note !== '' ? ['note' => $note] : []);
    };
    $move = function (string $to, ?string $note = null) use (&$o, $log) {
        $o['status'] = $to;
        $log($to, $note);
    };
    $reason = function () use ($a): string {
        $r = cut($a['reason'] ?? '', 200);
        if ($r === '') throw new UserError('Give a reason. The customer will see it.');
        return $r;
    };

    switch ($kind) {
        case 'accept':
            $need('new');
            $mins = max(5, min(180, (int) floor((float) ($a['mins'] ?? 0) + 0.5)));
            $o['eta'] = iso($ms + $mins * 60000);
            $move('preparing', "$mins min");
            break;
        case 'ready':
            $need('preparing');
            $move('ready');
            break;
        case 'dispatch':
            $need('ready', 'preparing');
            if ($o['type'] !== 'delivery') throw new UserError('Pickup orders aren’t sent out.');
            $rider = cut($a['rider'] ?? '', 60);
            if ($rider === '') throw new UserError('Choose a rider.');
            $o['rider'] = $rider;
            $move('out', $rider);
            break;
        case 'delivered':
        case 'picked_up':
            $kind === 'delivered' ? $need('out', 'ready') : $need('ready', 'preparing');
            if ($kind === 'picked_up' && $o['type'] !== 'pickup') throw new UserError('This is a delivery order.');
            if ($o['payment']['method'] === 'cod') {
                $total = $o['pricing']['total'];
                $cash = isset($a['cash']) ? max(0, whole($a['cash'])) : $total;
                $o['payment'] = ['status' => 'collected', 'cashCollected' => $cash, 'by' => $by] + $o['payment'];
                $move($kind, $cash !== $total ? "Cash collected $cash (bill $total)" : null);
            } else {
                $move($kind);
            }
            break;
        case 'cancel':
            if (in_array($o['status'], ['delivered', 'picked_up', 'cancelled'], true)) throw new UserError('This order is already closed.');
            $o['cancelReason'] = $reason();
            $move('cancelled', $o['cancelReason']);
            break;
        case 'claim':
            $need('awaiting_payment');
            if ($o['payment']['method'] !== 'wallet') throw new UserError('This order is cash on delivery.');
            if (!in_array($o['payment']['status'], ['awaiting', 'rejected'], true)) throw new UserError('We already have your payment details.');
            $tid = trim_u($a['tid'] ?? '');
            if (!preg_match('/^[A-Za-z0-9-]{6,32}$/D', $tid)) throw new UserError('Enter the transaction ID (TID) from your payment message.');
            $o['payment']['status'] = 'claimed';
            $o['payment']['tid'] = $tid;
            if (!empty($a['proof'])) $o['payment']['proof'] = $a['proof'];
            unset($o['payment']['reason']);
            $log('payment', "Paid, TID $tid");
            break;
        case 'verify':
            $need('awaiting_payment');
            if ($o['payment']['status'] !== 'claimed') throw new UserError('The customer hasn’t sent payment details yet.');
            $o['payment']['status'] = 'verified';
            $o['payment']['by'] = $by;
            $log('payment', 'Payment verified');
            $move('new');
            break;
        case 'reject':
            $need('awaiting_payment');
            $o['payment']['reason'] = $reason();
            $o['payment']['status'] = 'rejected';
            $o['payment']['by'] = $by;
            $log('payment', "Payment not found: {$o['payment']['reason']}");
            break;
        case 'expire':
            $need('awaiting_payment');
            if ($o['payment']['status'] === 'claimed') throw new UserError('Claimed payments never expire.');
            $o['cancelReason'] = 'Payment wasn’t received in time';
            $move('cancelled', $o['cancelReason']);
            break;
    }
    $o['updatedAt'] = $at;
    return $o;
}

/** a promo code's rules for the checkout preview (how often it was used stays private) */
function public_coupon(array $c): array
{
    $full = ($c['maxUses'] ?? 0) > 0 && ($c['used'] ?? 0) >= $c['maxUses'] ? 1 : 0;
    return ['maxUses' => $full, 'used' => $full] + $c;
}
