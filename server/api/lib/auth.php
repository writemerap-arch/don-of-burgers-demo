<?php
/** Staff logins. Sessions live in the database, so the kitchen tablet stays signed in and removed staff are out at once. */
declare(strict_types=1);

const COOKIE = 'shop_staff';
const SESSION_DAYS = 30;
const ROLES = ['owner', 'manager', 'kitchen'];

function is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}
function set_session_cookie(string $value, int $expires): void
{
    setcookie(COOKIE, $value, ['expires' => $expires, 'path' => rtrim(dirname($_SERVER['SCRIPT_NAME']), '/') . '/', 'secure' => is_https(), 'httponly' => true, 'samesite' => 'Lax']);
}

/** the signed-in person, or null */
function staff(): ?array
{
    static $me = false;
    if ($me !== false) return $me;
    $t = $_COOKIE[COOKIE] ?? '';
    if (!is_string($t) || strlen($t) !== 64) return $me = null;
    return $me = q('SELECT s.id, s.name, s.role, s.email FROM sessions x JOIN staff s ON s.id = x.staff_id WHERE x.id = ? AND x.expires_ms > ?', [hash('sha256', $t), now_ms()])->fetch() ?: null;
}

class SignedOut extends Exception {}

function need_staff(string ...$roles): array
{
    $s = staff();
    if (!$s) throw new SignedOut();
    if ($roles && !in_array($s['role'], $roles, true)) throw new UserError($roles === ['owner'] ? 'Only the owner can do this.' : 'Your role can’t change this.');
    return $s;
}

function sign_in(string $email, string $password): array
{
    $email = low(trim_u($email));
    $ip = 'login-ip:' . ($_SERVER['REMOTE_ADDR'] ?? '');
    $who = 'login:' . substr(hash('sha256', $email), 0, 40);
    if (too_many($who, 8, 15) || too_many($ip, 30, 15)) throw new UserError('Too many tries. Wait 15 minutes and try again.');
    $s = q('SELECT * FROM staff WHERE email = ?', [$email])->fetch();
    // check a password either way, so the time taken doesn't reveal which emails exist
    $ok = password_verify($password, $s['pass_hash'] ?? '$2y$10$pKF3x5EQqCPiY2uhn6zeIu6Wblv4wg365R2MDPM96H9MEUFLoFwDG') && $s;
    if (!$ok) {
        count_attempt($who);
        count_attempt($ip);
        throw new UserError('Wrong email or password.');
    }
    q('DELETE FROM attempts WHERE what = ?', [$who]);
    q('DELETE FROM sessions WHERE expires_ms < ?', [now_ms()]);
    $t = bin2hex(random_bytes(32));
    $until = time() + SESSION_DAYS * 86400;
    q('INSERT INTO sessions (id, staff_id, expires_ms) VALUES (?, ?, ?)', [hash('sha256', $t), $s['id'], $until * 1000]);
    set_session_cookie($t, $until);
    return ['name' => $s['name'], 'role' => $s['role']];
}

function sign_out(): void
{
    $t = $_COOKIE[COOKIE] ?? '';
    if (is_string($t) && $t !== '') q('DELETE FROM sessions WHERE id = ?', [hash('sha256', $t)]);
    set_session_cookie('', 1);
}

/** adds a person, or changes one; returns their id */
function save_staff(PDO $db, ?int $id, string $name, string $email, string $role, string $password): int
{
    $name = cut($name, 60);
    $email = low(trim_u($email));
    if ($name === '') throw new UserError('Add a name.');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) throw new UserError('Add a valid email.');
    if (!in_array($role, ROLES, true)) throw new UserError('Choose a role.');
    if (($id === null || $password !== '') && mb_strlen($password) < 8) throw new UserError('Use a password of at least 8 characters.');
    if (strlen($password) > 72) throw new UserError('Use a password of at most 72 characters.');
    $run = function (string $sql, array $a) use ($db) {
        $s = $db->prepare($sql);
        $s->execute($a);
    };
    try {
        if ($id === null) {
            $run('INSERT INTO staff (name, email, role, pass_hash) VALUES (?, ?, ?, ?)', [$name, $email, $role, password_hash($password, PASSWORD_DEFAULT)]);
            return (int) $db->lastInsertId();
        }
        $run('UPDATE staff SET name = ?, email = ?, role = ? WHERE id = ?', [$name, $email, $role, $id]);
        if ($password !== '') {
            $run('UPDATE staff SET pass_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $id]);
        }
        return $id;
    } catch (PDOException $e) {
        if (($e->errorInfo[1] ?? 0) === 1062) throw new UserError('Someone already uses that email.');
        throw $e;
    }
}
