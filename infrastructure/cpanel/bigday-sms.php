<?php
// ARS Big Day SMS relay. SmartPing does not answer the server Big Day runs on, so Big Day sends its codes through this file.
// It holds no secrets: they are in bigday-sms-settings.php, in a folder above the website's.
// It stores and logs nothing, and can send nothing but the approved text with a 6-digit code.
declare(strict_types=1);
ini_set('display_errors', '0');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex');

function answer(int $status, array $reply): void
{
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($reply);
    exit;
}

/** The settings are never read from this file's own folder, which anyone can open. */
function settings(): array
{
    for ($folder = dirname(__DIR__), $i = 0; $i < 4; $folder = dirname($folder), $i++) {
        if (@is_file("$folder/bigday-sms-settings.php")) {
            $found = include "$folder/bigday-sms-settings.php";
            return is_array($found) ? array_map(static function ($v) { return trim((string) $v); }, $found) : [];
        }
    }
    return [];
}

function missing(array $s): array
{
    $missing = array_values(array_filter(['relay_key', 'username', 'password', 'sender_id', 'template_id', 'text'], static function ($n) use ($s) { return ($s[$n] ?? '') === ''; }));
    if (!$missing && strlen($s['relay_key']) < 32) $missing[] = 'relay_key (32 characters or more)';
    if (!$missing && substr_count($s['text'], '{code}') !== 1) $missing[] = 'text (with {code} once)';
    return $missing;
}

/** Returns [HTTP status, body, curl error number, seconds]. Never throws the message's details. */
function ask(array $s, ?array $body): array
{
    $c = curl_init(($s['address'] ?? '') ?: 'https://pgapi.smartping.ai/fe/api/v1/message');
    curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 8]);
    if ($body !== null) {
        curl_setopt_array($c, [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($body), CURLOPT_HTTPAUTH => CURLAUTH_BASIC,
            CURLOPT_USERNAME => $s['username'], CURLOPT_PASSWORD => $s['password'], CURLOPT_HTTPHEADER => ['Accept: application/json', 'Content-Type: application/json'],
        ]);
    }
    $text = curl_exec($c);
    return [(int) curl_getinfo($c, CURLINFO_RESPONSE_CODE), is_string($text) ? $text : '', curl_errno($c), round((float) curl_getinfo($c, CURLINFO_TOTAL_TIME), 1)];
}

$s = settings();
$curl = function_exists('curl_init');

// Opened in a browser: says whether everything is ready. Sends nothing.
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    header('Content-Type: text/plain; charset=utf-8');
    $missing = missing($s);
    echo "ARS Big Day SMS relay\n\n";
    echo 'Settings file: ' . (!$s ? 'NOT FOUND. Put bigday-sms-settings.php in your home folder, above public_html' : ($missing ? 'MISSING ' . implode(', ', $missing) : 'complete')) . "\n";
    if (!$curl) exit("SmartPing: CANNOT ASK. Switch on the PHP extension curl\n");
    [$status, , $error, $seconds] = ask($s, null);
    echo 'SmartPing: ' . ($error ? "DOES NOT ANSWER this server (curl $error)" : "answers this server ($seconds s)") . "\n";
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') answer(405, ['accepted' => false, 'reason' => 'method']);
if (!$curl || missing($s)) answer(503, ['accepted' => false, 'reason' => 'relay not set up']);
if (!hash_equals($s['relay_key'], (string) ($_SERVER['HTTP_X_RELAY_KEY'] ?? ''))) answer(403, ['accepted' => false, 'reason' => 'relay key']);
$in = json_decode((string) file_get_contents('php://input', false, null, 0, 1000), true);
$mobile = is_array($in) && is_string($in['mobile'] ?? null) ? $in['mobile'] : '';
$code = is_array($in) && is_string($in['code'] ?? null) ? $in['code'] : '';
if (!preg_match('/^91[6-9]\d{9}$/D', $mobile) || !preg_match('/^\d{6}$/D', $code)) answer(400, ['accepted' => false, 'reason' => 'number or code']);

$extra = ['dltContentId' => $s['template_id']];
if (($s['entity_id'] ?? '') !== '') $extra['dltPrincipalEntityId'] = $s['entity_id'];
[$status, $text, $error] = ask($s, [
    'extra' => $extra, 'message' => ['recipient' => $mobile, 'text' => str_replace('{code}', $code, $s['text'])],
    'sender' => $s['sender_id'], 'unicode' => false,
]);
if ($error) answer(502, ['accepted' => false, 'reason' => "smartping no answer, curl $error"]);
$reply = json_decode($text, true);
// SmartPing can answer 200 and still refuse, so only its own word for "accepted" counts. Its text may hold the number, so it is not passed on.
if ($status === 200 && is_array($reply) && ($reply['state'] ?? null) === 'SUBMIT_ACCEPTED') {
    answer(200, ['accepted' => true, 'id' => substr((string) ($reply['transactionId'] ?? ''), 0, 100)]);
}
answer(502, ['accepted' => false, 'reason' => "smartping http $status" . (is_array($reply) && is_int($reply['statusCode'] ?? null) ? ", code {$reply['statusCode']}" : '')]);
