<?php
/** One-time setup: database details + the owner's login. Locks itself as soon as an owner exists. */
declare(strict_types=1);
ini_set('display_errors', '0');
require __DIR__ . '/lib/rules.php';
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/auth.php';
header('Cache-Control: no-store');
header('X-Frame-Options: DENY');
header('X-Robots-Tag: noindex');

$h = fn(mixed $s) => htmlspecialchars(str($s), ENT_QUOTES);
$code = is_file(__DIR__ . '/setup-code.php') ? str(require __DIR__ . '/setup-code.php') : '';
$error = $paste = '';
$done = false;
$in = array_map('trim_u', array_filter($_POST, 'is_string'));
$in['db_pass'] = is_string($_POST['db_pass'] ?? null) ? $_POST['db_pass'] : ''; // passwords exactly as typed
$in['password'] = is_string($_POST['password'] ?? null) ? $_POST['password'] : '';

$hasOwner = fn(PDO $db) => (int) $db->query("SELECT COUNT(*) FROM staff WHERE role = 'owner'")->fetchColumn() > 0;
$saved = is_file(CONFIG_FILE) ? require CONFIG_FILE : null;
$locked = false;
if ($saved) {
    try {
        $db = connect($saved);
        create_tables($db);
        $locked = $hasOwner($db);
    } catch (PDOException) {
        $error = 'The saved database details don’t work any more. Fix them below.';
    }
}

if (!$locked && $_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        if ($code === '' || !hash_equals($code, strtoupper($in['code'] ?? ''))) {
            usleep(700_000);
            throw new UserError('That setup code isn’t right. It’s in the file api/setup-code.php.');
        }
        if (!extension_loaded('gd')) throw new UserError('Turn on the “gd” PHP extension in Hostinger (Advanced → PHP Configuration → PHP extensions), then try again.');
        $conf = ['host' => ($in['db_host'] ?? '') ?: 'localhost', 'name' => $in['db_name'] ?? '', 'user' => $in['db_user'] ?? '', 'pass' => $in['db_pass']];
        try {
            $db = connect($conf);
        } catch (PDOException $e) {
            throw new UserError(match ($e->errorInfo[1] ?? $e->getCode()) {
                1045, 1044 => 'The database said no: check the database name, user and password.',
                1049 => 'There’s no database with that name.',
                default => 'Couldn’t reach the database. Check the host (usually localhost).',
            });
        }
        create_tables($db);
        if ($hasOwner($db)) throw new UserError('This database already has an owner. Use that login, or choose an empty database.');
        if (($in['password'] ?? '') !== ($_POST['password2'] ?? '')) throw new UserError('The two passwords don’t match.');
        save_staff($db, null, $in['name'] ?? '', $in['email'] ?? '', 'owner', $in['password']);
        $php = "<?php\n// Written by setup.php. Keep this file private.\nreturn " . var_export($conf, true) . ";\n";
        if (@file_put_contents(CONFIG_FILE, $php, LOCK_EX) === false) $paste = $php;
        else @chmod(CONFIG_FILE, 0600);
        foreach (['uploads/menu', 'private/proofs'] as $d) if (!is_dir(__DIR__ . "/$d")) @mkdir(__DIR__ . "/$d", 0755, true);
        $done = true;
    } catch (UserError $e) {
        $error = $e->getMessage();
    } catch (Throwable $e) {
        error_log('shop setup: ' . $e);
        $error = 'Something went wrong. Check the details and try again.';
    }
}
$field = fn(string $n, string $label, string $hint = '', string $type = 'text', string $extra = '') =>
    "<label><span>$label</span><input name=\"$n\" type=\"$type\" value=\"" . ($type === 'password' ? '' : $h($in[$n] ?? ($n === 'db_host' ? 'localhost' : ''))) . "\" $extra required>" . ($hint ? "<small>$hint</small>" : '') . '</label>';
?>
<!doctype html>
<html lang="en">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Set up ordering</title>
<style>
  body{margin:0;background:#f4f2ee;color:#1c1915;font:16px/1.5 system-ui,sans-serif}
  main{max-width:30rem;margin:0 auto;padding:2rem 1.2rem 4rem}
  h1{font-size:1.6rem;margin:0 0 .3rem} h2{font-size:1.05rem;margin:1.8rem 0 .6rem}
  label{display:block;margin:0 0 .9rem} span{display:block;font-weight:600;margin-bottom:.25rem} small{color:#5e5850}
  input{width:100%;box-sizing:border-box;font:inherit;padding:.65rem .75rem;border:1px solid #d1cbc1;border-radius:8px;background:#fff}
  button,.go{display:inline-block;font:inherit;font-weight:700;border:0;border-radius:8px;padding:.8rem 1.3rem;background:#1c1915;color:#fff;cursor:pointer;text-decoration:none;margin-top:.4rem}
  .err{background:#fde7e5;color:#8d1a13;padding:.7rem .9rem;border-radius:8px} .ok{background:#e3f3e8;padding:.7rem .9rem;border-radius:8px}
  textarea{width:100%;box-sizing:border-box;height:11rem;font:13px/1.4 ui-monospace,monospace}
</style>
<main>
<?php if ($locked): ?>
  <h1>Ordering is set up</h1>
  <p>This page is locked. Staff sign in at the admin.</p>
  <a class="go" href="../admin/">Open the admin</a>
<?php elseif ($done): ?>
  <h1>All set</h1>
  <?php if ($paste): ?>
    <p class="err">One thing left: the server wouldn’t let this page save the database details. In File Manager, create the file <b>api/config.php</b> and paste this in:</p>
    <textarea readonly><?= $h($paste) ?></textarea>
  <?php else: ?>
    <p class="ok">The database is ready and the owner’s login works.</p>
  <?php endif ?>
  <p><b>Sign in to the admin now.</b> The first time the owner signs in, the menu and settings are published and the site starts taking orders.</p>
  <a class="go" href="../admin/">Open the admin</a>
<?php else: ?>
  <h1>Set up ordering</h1>
  <p>Two minutes, once. You need the database you made in Hostinger (Databases → Management).</p>
  <?php if ($error): ?><p class="err" role="alert"><?= $h($error) ?></p><?php endif ?>
  <form method="post" autocomplete="off">
    <?= $field('code', 'Setup code', 'From the file api/setup-code.php, so nobody else can do this step before you.') ?>
    <h2>Database</h2>
    <?= $field('db_name', 'Database name', 'Hostinger adds letters in front, like u123456789_orders. Copy the whole name.') ?>
    <?= $field('db_user', 'Database user') ?>
    <?= $field('db_pass', 'Database password', '', 'password') ?>
    <?= $field('db_host', 'Database host', 'Leave as localhost unless Hostinger shows something else.') ?>
    <h2>Owner’s login</h2>
    <?= $field('name', 'Name') ?>
    <?= $field('email', 'Email', '', 'email') ?>
    <?= $field('password', 'Password', 'At least 8 characters.', 'password', 'minlength="8" autocomplete="new-password"') ?>
    <?= $field('password2', 'Password again', '', 'password', 'minlength="8" autocomplete="new-password"') ?>
    <button>Set up</button>
  </form>
<?php endif ?>
</main>
</html>
