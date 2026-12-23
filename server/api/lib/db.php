<?php
/** Database connection, tables and the shop's saved settings. Works on MySQL 5.7+/8 and MariaDB 10.4+. */
declare(strict_types=1);

const CONFIG_FILE = __DIR__ . '/../config.php';
const JSON_OUT = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR;

function connect(array $c): PDO
{
    $db = new PDO(
        "mysql:host={$c['host']};dbname={$c['name']};charset=utf8mb4" . (empty($c['port']) ? '' : ";port={$c['port']}"),
        $c['user'],
        $c['pass'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false],
    );
    $db->exec("SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION'");
    return $db;
}

function db(): PDO
{
    static $db = null;
    if ($db) return $db;
    if (!is_file(CONFIG_FILE)) throw new UserError('Ordering isn’t set up yet. Open /api/setup.php to finish.');
    return $db = connect(require CONFIG_FILE);
}

function q(string $sql, array $args = []): PDOStatement
{
    $s = db()->prepare($sql);
    $s->execute($args);
    return $s;
}

/** runs $f in a transaction, retrying when two orders land at the same instant (deadlock) */
function transact(callable $f): mixed
{
    for ($try = 1; ; $try++) {
        db()->beginTransaction();
        try {
            $r = $f();
            db()->commit();
            return $r;
        } catch (Throwable $e) {
            if (db()->inTransaction()) db()->rollBack();
            $code = $e instanceof PDOException ? ($e->errorInfo[1] ?? 0) : 0;
            if ($try >= 4 || !in_array($code, [1213, 1205], true)) throw $e;
            usleep(random_int(10, 60) * 1000 * $try);
        }
    }
}

/** safe to run again: only creates what's missing */
function create_tables(PDO $db): void
{
    $opts = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    foreach ([
        // menu, posters, settings, private settings: one JSON document each
        "CREATE TABLE IF NOT EXISTS shop_data (k VARCHAR(16) PRIMARY KEY, value LONGTEXT NOT NULL, updated_ms BIGINT NOT NULL) $opts",
        "CREATE TABLE IF NOT EXISTS staff (
            id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(60) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE,
            pass_hash VARCHAR(255) NOT NULL, role VARCHAR(10) NOT NULL) $opts",
        // times are UTC milliseconds, so the server's own timezone never matters
        "CREATE TABLE IF NOT EXISTS orders (
            id CHAR(36) PRIMARY KEY, no INT NOT NULL AUTO_INCREMENT UNIQUE, token CHAR(32) NOT NULL,
            status VARCHAR(20) NOT NULL, phone CHAR(11) NOT NULL, req_key CHAR(36) NULL UNIQUE,
            created_ms BIGINT NOT NULL, updated_ms BIGINT NOT NULL, doc LONGTEXT NOT NULL,
            KEY by_created (created_ms), KEY by_updated (updated_ms), KEY by_status (status), KEY by_phone (phone, created_ms)
        ) $opts AUTO_INCREMENT = 1001",
        "CREATE TABLE IF NOT EXISTS sessions (
            id CHAR(64) PRIMARY KEY, staff_id INT NOT NULL, expires_ms BIGINT NOT NULL, KEY by_staff (staff_id)) $opts",
        "CREATE TABLE IF NOT EXISTS attempts (what VARCHAR(100) NOT NULL, at_ms BIGINT NOT NULL, KEY by_what (what, at_ms)) $opts",
    ] as $sql) $db->exec($sql);
}

function now_ms(): int
{
    return (int) floor(microtime(true) * 1000);
}

/** the saved JSON text for each key that exists */
function shop_raw(array $keys): array
{
    $in = implode(',', array_fill(0, count($keys), '?'));
    return q("SELECT k, value FROM shop_data WHERE k IN ($in)", $keys)->fetchAll(PDO::FETCH_KEY_PAIR);
}

function decode(string $json): array
{
    return json_decode($json, true, 512, JSON_THROW_ON_ERROR);
}

/** too many of something (logins, orders) from one place lately? */
function too_many(string $what, int $max, int $minutes): bool
{
    return (int) q('SELECT COUNT(*) FROM attempts WHERE what = ? AND at_ms > ?', [$what, now_ms() - $minutes * 60000])->fetchColumn() >= $max;
}
function count_attempt(string $what): void
{
    q('INSERT INTO attempts (what, at_ms) VALUES (?, ?)', [$what, now_ms()]);
    if (random_int(1, 50) === 1) q('DELETE FROM attempts WHERE at_ms < ?', [now_ms() - 86400_000]);
}
