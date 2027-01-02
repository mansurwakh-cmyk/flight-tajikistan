<?php
/* account.php — player accounts and saved progress for ordinary PHP hosting (PHP 8.0+, no database needed).
   One POST with a JSON body; "action" is ping, register, login, load, save, logout or delete.
   Passwords are stored only as password_hash values, tokens only as SHA-256. Every data file begins with
   "<?php exit; ?>", so it shows nothing even if a web server is asked for it. */
declare(strict_types=1);
ini_set('display_errors', '0');

const GUARD = "<?php exit; ?>\n";
const MAX_BODY = 1048576;      // 1 MB
const TOKEN_DAYS = 180;
const ORIGINS = ['capacitor://localhost', 'https://localhost', 'http://localhost']; // the installed apps

function reply(int $code, array $body): void { http_response_code($code); echo json_encode($body, JSON_UNESCAPED_UNICODE); exit; }
function fail(string $why, int $code = 400): void { reply($code, ['error' => $why]); }

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($origin, ORIGINS, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Allow-Methods: POST');
    header('Vary: Origin');
}
$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method === 'OPTIONS') { http_response_code(204); exit; }
if ($method !== 'POST') fail('badRequest', 405);

$secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https' || ($_SERVER['SERVER_PORT'] ?? '') === '443';
if (!$secure && !getenv('FST_TEST')) fail('needHttps', 403); // a password is never accepted over an open connection
/* a browser page on another site may not use this */
if ($origin !== '' && !in_array($origin, ORIGINS, true) && (parse_url($origin, PHP_URL_HOST) ?: '') !== explode(':', $_SERVER['HTTP_HOST'] ?? '')[0]) fail('notAllowed', 403);

$raw = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
if ($raw === false || strlen($raw) > MAX_BODY) fail('tooBig', 413);
$in = json_decode($raw, false, 64);
if (!is_object($in)) fail('badRequest');
$text = fn(string $k): string => isset($in->$k) && is_string($in->$k) ? $in->$k : '';

/* the data lives outside the website's folder when the hosting allows it */
function dataDir(): string {
    $choices = getenv('FST_DATA') ? [getenv('FST_DATA')] : [dirname(__DIR__, 3) . '/fst-data', __DIR__ . '/data'];
    foreach ($choices as $d) {
        if ((@is_dir($d) || @mkdir($d, 0700, true)) && @is_writable($d)) {
            if (!@file_exists("$d/.htaccess")) @file_put_contents("$d/.htaccess", "Require all denied\n");
            return $d;
        }
    }
    fail('storage', 500);
}
function readData(string $file): ?array {
    $s = @file_get_contents($file);
    if ($s === false) return null;
    $v = json_decode(substr($s, strlen(GUARD)), false, 64);
    return is_object($v) ? (array)$v : null;
}
function writeData(string $file, array $v): void {
    $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp.php';
    if (file_put_contents($tmp, GUARD . json_encode($v, JSON_UNESCAPED_UNICODE)) === false || !rename($tmp, $file)) fail('storage', 500);
}
/* one request at a time for the same account or address */
function lock(string $file) { $h = fopen($file, 'c'); if (!$h || !flock($h, LOCK_EX)) fail('storage', 500); return $h; }

/* at most $max tries per $seconds from one address */
function limit(string $dir, string $what, int $max, int $seconds, bool $count): void {
    $file = "$dir/r_" . substr(hash('sha256', $what . '|' . ($_SERVER['REMOTE_ADDR'] ?? '')), 0, 32) . '.php';
    $h = lock("$file.lock");
    $v = readData($file);
    if (!$v || $v['until'] < time()) $v = ['n' => 0, 'until' => time() + $seconds];
    if ($v['n'] >= $max) fail('tooManyAttempts', 429);
    if ($count) { $v['n']++; writeData($file, $v); }
    flock($h, LOCK_UN);
}

/* the leaderboard: only players who asked to be on it; their sign-in name and results */
function board(string $dir, string $name, ?object $data): void {
    $file = "$dir/board.php";
    $h = lock("$dir/board.lock");
    $list = readData($file) ?? [];
    unset($list[$name]);
    $num = fn($v, int $max): int => is_int($v) || is_float($v) ? (int)max(0, min($max, $v)) : 0;
    if ($data && ($data->settings->board ?? false) === true) {
        $list[$name] = ['xp' => $num($data->xp ?? 0, 100000000), 'minutes' => $num($data->minutes ?? 0, 10000000), 'best' => $num($data->stats->best ?? 0, 100), 'flights' => $num($data->flights ?? 0, 1000000)];
    }
    writeData($file, $list);
    flock($h, LOCK_UN);
}

$action = $text('action');
if ($action === 'ping') { dataDir(); reply(200, ['ok' => true, 'service' => 'fst-account']); }
$dir = dataDir();
if ($action === 'top') {
    $players = [];
    foreach (readData("$dir/board.php") ?? [] as $n => $p) $players[] = ['name' => (string)$n] + (array)$p;
    /* the best of each kind, so the answer stays small however many join */
    $keep = [];
    foreach (['best', 'minutes', 'xp'] as $key) {
        usort($players, fn($a, $b) => $b[$key] <=> $a[$key]);
        foreach (array_slice($players, 0, 20) as $p) $keep[$p['name']] = $p;
    }
    reply(200, ['players' => array_values($keep)]);
}

$name = strtolower(trim($text('name')));
$token = $text('token');
if (in_array($action, ['load', 'save', 'logout', 'delete'], true)) $name = explode('.', $token)[0];
if (!preg_match('/^[a-z0-9_]{3,20}$/', $name)) fail(in_array($action, ['register', 'login'], true) ? 'badName' : 'badToken', in_array($action, ['register', 'login'], true) ? 400 : 401);
$file = "$dir/u_$name.php";
$lock = lock("$dir/u_$name.lock");
$user = readData($file);

function newToken(array &$user, string $name): string {
    $token = $name . '.' . bin2hex(random_bytes(32));
    $keep = array_values(array_filter(array_map(fn($t) => (array)$t, $user['tokens']), fn($t) => $t['until'] > time()));
    $keep[] = ['hash' => hash('sha256', $token), 'until' => time() + TOKEN_DAYS * 86400];
    $user['tokens'] = array_slice($keep, -10);
    return $token;
}

if ($action === 'register') {
    limit($dir, 'register', 10, 3600, true);
    $pass = $text('password');
    if (strlen($pass) < 8 || strlen($pass) > 72) fail('weakPassword');
    if (preg_match('/^(.)\1+$/', $pass) || stripos($pass, $name) !== false || in_array(strtolower($pass), ['12345678', '123456789', '1234567890', '87654321', 'password', 'password1', 'qwerty123', 'qwertyui', '11223344', 'iloveyou'], true)) fail('commonPassword');
    if ($user !== null) fail('nameTaken', 409);
    $user = ['name' => $name, 'pass' => password_hash($pass, PASSWORD_DEFAULT), 'created' => time(), 'tokens' => [], 'fails' => 0, 'lockedUntil' => 0, 'rev' => 0, 'data' => null, 'saved' => 0];
    $token = newToken($user, $name);
    writeData($file, $user);
    reply(200, ['token' => $token, 'name' => $name, 'rev' => 0]);
}
if ($action === 'login') {
    limit($dir, 'login', 20, 900, false);
    if ($user === null) { limit($dir, 'login', 20, 900, true); password_hash($text('password'), PASSWORD_DEFAULT); fail('wrongPassword', 401); }
    if ($user['lockedUntil'] > time()) fail('tooManyAttempts', 429);
    if (!password_verify($text('password'), $user['pass'])) {
        limit($dir, 'login', 20, 900, true);
        if (++$user['fails'] >= 5) { $user['fails'] = 0; $user['lockedUntil'] = time() + 900; }
        writeData($file, $user);
        fail('wrongPassword', 401);
    }
    $user['fails'] = 0;
    $token = newToken($user, $name);
    writeData($file, $user);
    reply(200, ['token' => $token, 'name' => $name, 'rev' => $user['rev']]);
}

/* everything below needs a valid token */
$hash = hash('sha256', $token);
$known = false;
foreach ($user['tokens'] ?? [] as $t) { $t = (array)$t; if ($t['until'] > time() && hash_equals($t['hash'], $hash)) $known = true; }
if (!$known) fail('badToken', 401);

if ($action === 'load') reply(200, ['rev' => $user['rev'], 'saved' => $user['saved'], 'data' => $user['data']]);
if ($action === 'save') {
    if (!isset($in->data) || !is_object($in->data)) fail('badRequest');
    if (!isset($in->rev) || $in->rev !== $user['rev']) reply(409, ['error' => 'conflict', 'rev' => $user['rev']]); // another device saved in between
    $user['data'] = $in->data; $user['rev']++; $user['saved'] = time();
    writeData($file, $user);
    board($dir, $name, $in->data);
    reply(200, ['rev' => $user['rev'], 'saved' => $user['saved']]);
}
if ($action === 'logout') {
    $user['tokens'] = array_values(array_filter(array_map(fn($t) => (array)$t, $user['tokens']), fn($t) => $t['hash'] !== $hash));
    writeData($file, $user);
    reply(200, ['ok' => true]);
}
if ($action === 'delete') {
    if (!password_verify($text('password'), $user['pass'])) { limit($dir, 'login', 20, 900, true); fail('wrongPassword', 401); }
    unlink($file);
    board($dir, $name, null);
    reply(200, ['ok' => true]);
}
fail('badRequest');
