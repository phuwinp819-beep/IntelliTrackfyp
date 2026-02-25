<?php
if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'lifetime' => 0,
        'path'     => '/',
        'secure'   => isset($_SERVER['HTTPS']),
        'httponly' => true,
        'samesite' => 'Strict'
    ]);
    session_start();
}

header('Content-Type: application/json');
require_once __DIR__ . '/../config/database.php';

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}

$method  = $_SERVER['REQUEST_METHOD'];
$user_id = (int)$_SESSION['user_id'];

// ─── Helpers (unchanged logic) ────────────────────────────────────────────────

function getCsrfToken(): string {
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function validateCsrf(array $data): bool {
    $token = $data['csrf_token'] ?? '';
    return hash_equals(getCsrfToken(), $token);
}

function validatePasswordStrength(string $password): ?string {
    if (strlen($password) < 8)               return 'Password must be at least 8 characters long';
    if (strlen($password) > 255)             return 'Password is too long';
    if (!preg_match('/[A-Z]/', $password))   return 'Password must contain at least one uppercase letter';
    if (!preg_match('/[a-z]/', $password))   return 'Password must contain at least one lowercase letter';
    if (!preg_match('/[0-9]/', $password))   return 'Password must contain at least one number';
    if (!preg_match('/[\W_]/', $password))   return 'Password must contain at least one special character (e.g. !@#$%)';
    return null;
}

function sanitizeName(string &$name): ?string {
    $name = strip_tags($name);
    $name = str_replace("\0", '', $name);
    $name = trim($name);
    if (strlen($name) < 2 || strlen($name) > 100) return 'Name must be between 2 and 100 characters';
    if (!preg_match('/^[\p{L}\s\'\-\.]+$/u', $name)) return 'Name may only contain letters, spaces, hyphens, apostrophes, or periods';
    return null;
}

function rateLimit(string $key, int $maxAttempts = 5, int $windowSeconds = 300): bool {
    $sessionKey = 'rl_' . $key . '_' . (int)$_SESSION['user_id'];
    $now        = time();
    if (!isset($_SESSION[$sessionKey])) {
        $_SESSION[$sessionKey] = ['count' => 0, 'reset_at' => $now + $windowSeconds];
    }
    if ($now >= $_SESSION[$sessionKey]['reset_at']) {
        $_SESSION[$sessionKey] = ['count' => 0, 'reset_at' => $now + $windowSeconds];
    }
    if ($_SESSION[$sessionKey]['count'] >= $maxAttempts) return false;
    $_SESSION[$sessionKey]['count']++;
    return true;
}

// ═══════════════════════ GET ═════════════════════════════════════════════════
if ($method === 'GET') {
    try {
        $pdo  = getDBConnection();
        $stmt = $pdo->prepare("
            SELECT user_name, user_email, user_role, created_at
            FROM users
            WHERE user_id = ?
        ");
        $stmt->execute([$user_id]);
        $user = $stmt->fetch();

        if (!$user) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'User not found']);
            exit;
        }

        $user['joined_date'] = 'N/A';
        if (!empty($user['created_at'])) {
            $user['joined_date'] = (new DateTime($user['created_at']))->format('F Y');
        }

        // Normalise key names for the frontend
        $user['User_name']  = $user['user_name'];
        $user['User_email'] = $user['user_email'];
        $user['User_role']  = $user['user_role'];

        echo json_encode([
            'success'    => true,
            'user'       => $user,
            'csrf_token' => getCsrfToken()
        ]);

    } catch (Exception $e) {
        error_log("Settings GET error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error loading settings. Please try again.']);
    }
    exit;
}

// ═══════════════════════ POST ════════════════════════════════════════════════
if ($method === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid JSON data']);
        exit;
    }

    if (!validateCsrf($data)) {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Invalid or missing security token. Please refresh the page and try again.']);
        exit;
    }

    $action = $data['action'] ?? '';

    // ── UPDATE PROFILE ────────────────────────────────────────────────────────
    if ($action === 'update_profile') {
        $name  = trim($data['name']  ?? '');
        $email = trim($data['email'] ?? '');
        $role  = trim($data['role']  ?? '');

        if ($err = sanitizeName($name)) { http_response_code(400); echo json_encode(['success' => false, 'message' => $err]); exit; }
        if (empty($email))             { http_response_code(400); echo json_encode(['success' => false, 'message' => 'Email is required']); exit; }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { http_response_code(400); echo json_encode(['success' => false, 'message' => 'Invalid email format']); exit; }

        $allowed_roles = ['Undergraduate Student', 'Graduate Student', 'PhD Student', 'Researcher', 'Other'];
        if (!empty($role) && !in_array($role, $allowed_roles, true)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Invalid role selected']);
            exit;
        }

        try {
            $pdo = getDBConnection();

            // Check email uniqueness
            $stmt = $pdo->prepare("SELECT user_id FROM users WHERE user_email = ? AND user_id != ?");
            $stmt->execute([$email, $user_id]);
            if ($stmt->fetch()) {
                http_response_code(409);
                echo json_encode(['success' => false, 'message' => 'Email already in use by another account']);
                exit;
            }

            $stmt = $pdo->prepare("
                UPDATE users SET user_name = ?, user_email = ?, user_role = ?
                WHERE user_id = ?
            ");
            $stmt->execute([$name, $email, $role, $user_id]);

            $_SESSION['user_name']  = $name;
            $_SESSION['user_email'] = $email;
            $_SESSION['user_role']  = $role;

            echo json_encode([
                'success' => true,
                'message' => 'Profile updated successfully',
                'user'    => ['User_name' => $name, 'User_email' => $email, 'User_role' => $role]
            ]);

        } catch (Exception $e) {
            error_log("Profile update error: " . $e->getMessage());
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Failed to update profile. Please try again.']);
        }
        exit;
    }

    // ── CHANGE PASSWORD ───────────────────────────────────────────────────────
    if ($action === 'change_password') {
        if (!rateLimit('pw_change', 5, 300)) {
            http_response_code(429);
            echo json_encode(['success' => false, 'message' => 'Too many attempts. Please wait 5 minutes before trying again.']);
            exit;
        }

        $current_password = $data['current_password']  ?? '';
        $new_password     = $data['new_password']      ?? '';
        $confirm_password = $data['confirm_password']  ?? '';

        if (empty($current_password) || empty($new_password) || empty($confirm_password)) {
            http_response_code(400); echo json_encode(['success' => false, 'message' => 'All password fields are required']); exit;
        }
        if ($new_password !== $confirm_password) {
            http_response_code(400); echo json_encode(['success' => false, 'message' => 'New passwords do not match']); exit;
        }
        if ($err = validatePasswordStrength($new_password)) {
            http_response_code(400); echo json_encode(['success' => false, 'message' => $err]); exit;
        }
        if ($current_password === $new_password) {
            http_response_code(400); echo json_encode(['success' => false, 'message' => 'New password must be different from your current password']); exit;
        }

        try {
            $pdo  = getDBConnection();
            $stmt = $pdo->prepare("SELECT user_password FROM users WHERE user_id = ?");
            $stmt->execute([$user_id]);
            $user = $stmt->fetch();

            if (!$user) { http_response_code(404); echo json_encode(['success' => false, 'message' => 'User not found']); exit; }
            if (!password_verify($current_password, $user['user_password'])) {
                http_response_code(401); echo json_encode(['success' => false, 'message' => 'Current password is incorrect']); exit;
            }

            $new_hash = password_hash($new_password, PASSWORD_BCRYPT, ['cost' => 12]);
            $stmt = $pdo->prepare("UPDATE users SET user_password = ? WHERE user_id = ?");
            $stmt->execute([$new_hash, $user_id]);

            session_regenerate_id(true);
            echo json_encode(['success' => true, 'message' => 'Password changed successfully']);

        } catch (Exception $e) {
            error_log("Password change error: " . $e->getMessage());
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Failed to change password. Please try again.']);
        }
        exit;
    }

    // ── DELETE ACCOUNT ────────────────────────────────────────────────────────
    if ($action === 'delete_account') {
        $password = $data['password'] ?? '';
        if (empty($password)) {
            http_response_code(400); echo json_encode(['success' => false, 'message' => 'Password is required to delete your account']); exit;
        }

        try {
            $pdo  = getDBConnection();
            $stmt = $pdo->prepare("SELECT user_password FROM users WHERE user_id = ?");
            $stmt->execute([$user_id]);
            $user = $stmt->fetch();

            if (!$user) { http_response_code(404); echo json_encode(['success' => false, 'message' => 'User not found']); exit; }
            if (!password_verify($password, $user['user_password'])) {
                http_response_code(401); echo json_encode(['success' => false, 'message' => 'Incorrect password. Account not deleted.']); exit;
            }

            $stmt = $pdo->prepare("DELETE FROM users WHERE user_id = ?");
            $stmt->execute([$user_id]);

            $_SESSION = [];
            if (isset($_COOKIE[session_name()])) setcookie(session_name(), '', time() - 3600, '/');
            session_destroy();

            echo json_encode(['success' => true, 'message' => 'Account deleted successfully']);

        } catch (Exception $e) {
            error_log("Account deletion error: " . $e->getMessage());
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Failed to delete account. Please try again.']);
        }
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid action']);
    exit;
}

http_response_code(405);
echo json_encode(['success' => false, 'message' => 'Method not allowed']);
?>
