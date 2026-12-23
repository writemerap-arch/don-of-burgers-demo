<?php
/**
 * The live backend for real orders: plain PHP + MySQL, made for shared hosting (Hostinger).
 * The website calls api/index.php?a=<action>; src/shop/backend/php.ts is the other end.
 * Prices, permissions and order steps are decided here, never by the browser.
 */
declare(strict_types=1);
ini_set('display_errors', '0');
require __DIR__ . '/lib/rules.php';
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/files.php';

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');

/** sends JSON; pieces that are already JSON text go in as Raw so nothing about them changes */
final class Raw
{
    public function __construct(public string $json) {}
}
function send(mixed $v, int $code = 200): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    if ($v instanceof Raw) exit($v->json);
    if (is_array($v) && array_filter($v, fn($x) => $x instanceof Raw)) {
        $parts = [];
        foreach ($v as $k => $x) $parts[] = json_encode((string) $k, JSON_OUT) . ':' . ($x instanceof Raw ? $x->json : json_encode($x, JSON_OUT));
        exit('{' . implode(',', $parts) . '}');
    }
    exit(json_encode($v, JSON_OUT));
}
function raw_list(array $docs): Raw
{
    return new Raw('[' . implode(',', $docs) . ']');
}

function body(): array
{
    if ($_POST || $_FILES) return $_POST;
    $raw = file_get_contents('php://input', length: 4_000_000);
    $v = $raw === '' ? [] : json_decode($raw, true, 64);
    if (!is_array($v)) throw new UserError('That request couldn’t be read. Refresh the page and try again.');
    return $v;
}
function uuid(): string
{
    $b = random_bytes(16);
    $b[6] = chr(ord($b[6]) & 0x0f | 0x40);
    $b[8] = chr(ord($b[8]) & 0x3f | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

function save_order(array $o): void
{
    // updated_ms never goes backwards or repeats for an order, so polling always sees the change
    q('UPDATE orders SET status = ?, doc = ?, updated_ms = GREATEST(updated_ms + 1, ?) WHERE id = ?', [$o['status'], json_encode($o, JSON_OUT), now_ms(), $o['id']]);
}

/** cancels wallet orders nobody paid for in time (there is no background job on shared hosting, so it runs when someone looks) */
function expire_unpaid(): void
{
    $store = shop_raw(['store'])['store'] ?? null;
    if (!$store) return;
    $limit = now_ms() - max(5, (int) (decode($store)['payments']['walletTimeoutMins'] ?? 30)) * 60000;
    foreach (q("SELECT id FROM orders WHERE status = 'awaiting_payment' AND created_ms < ? LIMIT 50", [$limit])->fetchAll(PDO::FETCH_COLUMN) as $id) {
        transact(function () use ($id) {
            $o = decode(q('SELECT doc FROM orders WHERE id = ? FOR UPDATE', [$id])->fetchColumn());
            if ($o['status'] === 'awaiting_payment' && $o['payment']['status'] !== 'claimed') save_order(apply_action($o, ['kind' => 'expire'], 'system', 'system', now_ms()));
        });
    }
}

/** the customer's own order, if the token matches */
function own_order(array $in, bool $lock = false): ?array
{
    $row = q('SELECT token, doc FROM orders WHERE id = ?' . ($lock ? ' FOR UPDATE' : ''), [str($in['id'] ?? '')])->fetch();
    return $row && hash_equals($row['token'], str($in['token'] ?? '')) ? $row : null;
}

$GET = [
    'shop' => function () {
        $d = shop_raw(['catalog', 'content', 'store']);
        send(['catalog' => new Raw($d['catalog'] ?? 'null'), 'content' => new Raw($d['content'] ?? 'null'), 'store' => new Raw($d['store'] ?? 'null')]);
    },
    'order' => function () {
        expire_unpaid();
        $row = own_order($_GET);
        send($row ? new Raw($row['doc']) : null);
    },
    'coupon' => function () {
        $ip = 'coupon:' . ($_SERVER['REMOTE_ADDR'] ?? '');
        if (too_many($ip, 40, 10)) throw new UserError('Too many tries. Wait a few minutes.');
        count_attempt($ip);
        $code = mb_strtoupper(trim_u($_GET['code'] ?? ''), 'UTF-8');
        $priv = decode(shop_raw(['priv'])['priv'] ?? '[]');
        $c = find(arr($priv['coupons'] ?? null), fn($c) => mb_strtoupper($c['code'], 'UTF-8') === $code);
        send($c ? public_coupon($c) : null);
    },
    'me' => function () {
        $s = staff();
        send($s ? ['name' => $s['name'], 'role' => $s['role']] : null);
    },
    'admin' => function () {
        need_staff();
        $d = shop_raw(['catalog', 'content', 'store', 'priv']);
        send(array_combine($k = ['catalog', 'content', 'store', 'priv'], array_map(fn($x) => new Raw($d[$x] ?? 'null'), $k)));
    },
    // everything since a date (history), or everything changed since the last look (the live board)
    'orders' => function () {
        need_staff();
        expire_unpaid();
        $now = now_ms();
        if (isset($_GET['changed'])) {
            // look back a little further than asked: an order can finish saving just after a later one
            $docs = q('SELECT doc FROM orders WHERE updated_ms > ? ORDER BY updated_ms LIMIT 500', [(int) $_GET['changed'] - 10_000]);
        } else {
            $since = strtotime(str($_GET['since'] ?? '')) ?: 0;
            $docs = q('SELECT doc FROM orders WHERE created_ms >= ? ORDER BY created_ms DESC LIMIT 5000', [$since * 1000]);
        }
        send(['now' => $now, 'orders' => raw_list($docs->fetchAll(PDO::FETCH_COLUMN))]);
    },
    'proof' => function () {
        need_staff('owner', 'manager');
        send_proof(str($_GET['file'] ?? ''));
    },
    'staff' => function () {
        need_staff('owner');
        send(q('SELECT id, name, email, role FROM staff ORDER BY id')->fetchAll());
    },
];

$POST = [
    'place' => function (array $in) {
        $req = arr($in['req'] ?? null);
        // the same tap sent twice (bad signal) gets the same order back, not a second one
        $key = preg_match('/^[a-f0-9-]{36}$/D', str($in['key'] ?? '')) ? $in['key'] : null;
        $again = fn() => $key ? q('SELECT doc FROM orders WHERE req_key = ?', [$key])->fetchColumn() : false;
        if ($doc = $again()) send(['ok' => true, 'order' => new Raw($doc)]);

        $ip = 'order-ip:' . ($_SERVER['REMOTE_ADDR'] ?? '');
        $phone = normalize_phone($req['customer']['phone'] ?? '');
        $busy = ['ok' => false, 'errors' => ['You’ve just placed a few orders. Please call us if you need to change one.']];
        // many phones share one address on mobile networks, so that limit is loose
        if (too_many($ip, 40, 15)) send($busy);
        try {
            $r = transact(function () use ($req, $key, $phone, $busy) {
                // locking the private settings makes "max uses" exact and orders from one number queue up
                $priv = q("SELECT value FROM shop_data WHERE k = 'priv' FOR UPDATE")->fetchColumn();
                $d = shop_raw(['catalog', 'store']);
                if (!$priv || count($d) < 2) return ['ok' => false, 'errors' => ['The shop isn’t set up yet']];
                $priv = decode($priv);
                $ms = now_ms();
                if ($phone !== '' && (int) q('SELECT COUNT(*) FROM orders WHERE phone = ? AND created_ms > ?', [$phone, $ms - 900_000])->fetchColumn() >= 3) return $busy;
                $r = build_order(decode($d['catalog']), decode($d['store']), $priv, $req, $ms, 0, uuid(), bin2hex(random_bytes(16)));
                if (!$r['ok']) return $r;
                $o = $r['order'];
                q('INSERT INTO orders (id, token, status, phone, req_key, created_ms, updated_ms, doc) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [$o['id'], $o['token'], $o['status'], $o['customer']['phone'], $key, $ms, $ms, '']);
                $o['no'] = (int) db()->lastInsertId() ?: (int) q('SELECT no FROM orders WHERE id = ?', [$o['id']])->fetchColumn();
                q('UPDATE orders SET doc = ? WHERE id = ?', [json_encode($o, JSON_OUT), $o['id']]);
                if (isset($r['couponUsed'])) {
                    foreach ($priv['coupons'] as &$c) if (mb_strtoupper($c['code'], 'UTF-8') === $r['couponUsed']) $c['used'] = ($c['used'] ?? 0) + 1;
                    unset($c);
                    q("UPDATE shop_data SET value = ? WHERE k = 'priv'", [json_encode($priv, JSON_OUT)]);
                }
                return ['ok' => true, 'order' => $o];
            });
        } catch (PDOException $e) {
            if (($e->errorInfo[1] ?? 0) === 1062 && ($doc = $again())) send(['ok' => true, 'order' => new Raw($doc)]);
            throw $e;
        }
        if ($r['ok']) count_attempt($ip);
        send($r);
    },
    'claim' => function (array $in) {
        if (!own_order($in)) throw new UserError('We can’t find this order.');
        $o = transact(function () use ($in) {
            $o = decode(own_order($in, true)['doc']);
            $a = ['kind' => 'claim', 'tid' => $in['tid'] ?? ''];
            apply_action($o, $a, 'customer', 'customer', now_ms()); // refuse before storing a file
            if (!empty($_FILES['proof'])) $a['proof'] = 'proofs/' . save_picture($_FILES['proof'], PROOF_DIR, 4_000_000);
            $o = apply_action($o, $a, 'customer', 'customer', now_ms());
            save_order($o);
            return $o;
        });
        send($o);
    },
    'login' => fn(array $in) => send(sign_in(str($in['email'] ?? ''), str($in['password'] ?? ''))),
    'logout' => function () {
        sign_out();
        send(true);
    },
    'save' => function (array $in) {
        $key = str($in['key'] ?? '');
        if (!in_array($key, ['catalog', 'content', 'store', 'priv'], true)) throw new UserError('Nothing to save.');
        need_staff(...($key === 'priv' ? ['owner'] : ['owner', 'manager']));
        // kept as the exact JSON the admin sent ({} stays {})
        $value = json_decode(file_get_contents('php://input'), false, 64, JSON_THROW_ON_ERROR)->value ?? null;
        if (!is_object($value)) throw new UserError('Nothing to save.');
        check_shape($key, arr($in['value']));
        transact(function () use ($key, $value, $in) {
            $old = q('SELECT value FROM shop_data WHERE k = ? FOR UPDATE', [$key])->fetchColumn();
            if (!empty($in['ifMissing']) && $old !== false) return;
            if ($key === 'priv' && $old) {
                // orders may have used a code while the owner had the page open: the count here is the true one
                $used = array_column(arr(decode($old)['coupons'] ?? null), 'used', 'code');
                foreach ($value->coupons as $c) $c->used = $used[$c->code] ?? 0;
            }
            q('REPLACE INTO shop_data (k, value, updated_ms) VALUES (?, ?, ?)', [$key, json_encode($value, JSON_OUT), now_ms()]);
        });
        send(true);
    },
    'act' => function (array $in) {
        $s = need_staff();
        send(transact(function () use ($in, $s) {
            $doc = q('SELECT doc FROM orders WHERE id = ? FOR UPDATE', [str($in['id'] ?? '')])->fetchColumn();
            if (!$doc) throw new UserError('Order not found.');
            $o = apply_action(decode($doc), arr($in['action'] ?? null), $s['role'], $s['name'], now_ms());
            save_order($o);
            return $o;
        }));
    },
    'upload' => function () {
        need_staff('owner', 'manager');
        send(['file' => save_picture($_FILES['file'] ?? null, MENU_DIR, 8_000_000)]);
    },
    'staff_save' => function (array $in) {
        $me = need_staff('owner');
        $id = empty($in['id']) ? null : (int) $in['id'];
        if ($id === (int) $me['id'] && ($in['role'] ?? '') !== 'owner') throw new UserError('You can’t take the owner role away from yourself.');
        $id2 = save_staff(db(), $id, str($in['name'] ?? ''), str($in['email'] ?? ''), str($in['role'] ?? ''), str($in['password'] ?? ''));
        // a new password signs that person out everywhere else
        if ($id && !empty($in['password'])) q('DELETE FROM sessions WHERE staff_id = ? AND id <> ?', [$id, hash('sha256', str($_COOKIE[COOKIE] ?? ''))]);
        send(['id' => $id2]);
    },
    'staff_delete' => function (array $in) {
        $me = need_staff('owner');
        $id = (int) ($in['id'] ?? 0);
        if ($id === (int) $me['id']) throw new UserError('You can’t remove yourself.');
        q('DELETE FROM sessions WHERE staff_id = ?', [$id]);
        q('DELETE FROM staff WHERE id = ?', [$id]);
        send(true);
    },
];

/** refuses data that would break pricing for every customer */
function check_shape(string $key, array $v): void
{
    $money = fn($n) => is_int($n) && $n >= 0 && $n < 10_000_000;
    $bad = new UserError('Something in that change isn’t right. Check the prices and try again.');
    if ($key === 'catalog') {
        foreach (arr($v['categories'] ?? null) as $c) foreach (arr($c['items'] ?? null) as $i) if (str($i['id'] ?? '') === '' || str($i['name'] ?? '') === '' || !$money($i['price'] ?? null)) throw $bad;
        foreach (arr($v['groups'] ?? null) as $g) {
            if (str($g['id'] ?? '') === '' || !$money($g['min'] ?? null) || !$money($g['max'] ?? null)) throw $bad;
            foreach (arr($g['options'] ?? null) as $o) if (str($o['id'] ?? '') === '' || str($o['name'] ?? '') === '' || !$money($o['price'] ?? null)) throw $bad;
        }
        if (empty($v['categories']) || !isset($v['groups'])) throw $bad;
    } elseif ($key === 'store') {
        if (!in_array($v['status'] ?? '', ['open', 'busy', 'closed'], true) || !isset($v['orderTypes'], $v['zones'], $v['payments'], $v['tax'])) throw $bad;
        foreach ($v['zones'] as $z) if (!$money($z['fee'] ?? null) || !$money($z['minOrder'] ?? null)) throw $bad;
    } elseif ($key === 'priv') {
        if (!is_array($v['coupons'] ?? null) || !is_array($v['blockedPhones'] ?? null)) throw $bad;
        foreach ($v['coupons'] as $c) if (str($c['code'] ?? '') === '' || !in_array($c['kind'] ?? '', ['percent', 'fixed'], true) || !$money($c['value'] ?? null)) throw $bad;
    }
}

try {
    $a = str($_GET['a'] ?? '');
    $post = $_SERVER['REQUEST_METHOD'] === 'POST';
    // other websites can't send this header, so they can't act as signed-in staff
    if ($post && ($_SERVER['HTTP_X_SHOP'] ?? '') !== '1') send(['error' => 'Refresh the page and try again.'], 403);
    $f = ($post ? $POST : $GET)[$a] ?? null;
    if (!$f) send(['error' => 'Not found'], 404);
    $post ? $f($a === 'upload' ? [] : body()) : $f();
} catch (SignedOut) {
    send(['error' => 'Please sign in again.', 'signedOut' => true], 401);
} catch (UserError $e) {
    send(['error' => $e->getMessage()], 400);
} catch (Throwable $e) {
    error_log('shop api: ' . $e);
    send(['error' => 'Something went wrong on our side. Try again in a minute.'], 500);
}
