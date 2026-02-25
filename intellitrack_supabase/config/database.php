<?php
// ─── Supabase / PostgreSQL connection ─────────────────────────────────────────
// Set these via environment variables on your server, OR replace the fallback
// strings with your actual Supabase credentials.
//
//  DB_HOST  → Settings → Database → Host   (e.g. db.xxxx.supabase.co)
//  DB_PASS  → the password you chose when you created the Supabase project
//  DB_USER  → postgres  (default)
//  DB_NAME  → postgres  (default)
//  DB_PORT  → 5432      (default)

$db_host = getenv('DB_HOST') ?: 'db.YOURPROJECT.supabase.co'; // <── change this
$db_user = getenv('DB_USER') ?: 'postgres';
$db_pass = getenv('DB_PASS') ?: 'YOUR_DB_PASSWORD';           // <── change this
$db_name = getenv('DB_NAME') ?: 'postgres';
$db_port = getenv('DB_PORT') ?: '5432';


/**
 * Returns a PDO connection to the PostgreSQL database.
 * Throws a 503 JSON response on failure.
 */
function getDBConnection(): PDO {
    global $db_host, $db_user, $db_pass, $db_name, $db_port;

    static $pdo = null;          // reuse within a single request
    if ($pdo !== null) return $pdo;

    $dsn = "pgsql:host={$db_host};port={$db_port};dbname={$db_name}";
    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];

    try {
        $pdo = new PDO($dsn, $db_user, $db_pass, $options);
        return $pdo;
    } catch (PDOException $e) {
        error_log("Database connection failed: " . $e->getMessage());
        http_response_code(503);
        die(json_encode([
            'success' => false,
            'message' => 'Database service temporarily unavailable. Please try again in a moment.'
        ]));
    }
}


/**
 * No-op kept for API compatibility – PDO closes automatically when $pdo goes
 * out of scope.  Calling this will NOT break anything.
 */
function closeDBConnection($conn): void {
    // nothing needed for PDO
}


// Set timezone
date_default_timezone_set('Asia/Kuala_Lumpur');
?>
