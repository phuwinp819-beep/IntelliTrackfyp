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

$method = $_SERVER['REQUEST_METHOD'];

// ═══════════════════════ POST ════════════════════════════════════════════════
if ($method === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);

    if (json_last_error() !== JSON_ERROR_NONE) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid JSON data']);
        exit;
    }

    $action = $data['action'] ?? '';

    // ── LOGIN ─────────────────────────────────────────────────────────────────
    if ($action === 'login') {
        $email    = trim($data['email']    ?? '');
        $password = $data['password'] ?? '';

        if (empty($email) || empty($password)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Email and password are required']);
            exit;
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Invalid email format']);
            exit;
        }

        try {
            $pdo  = getDBConnection();
            $stmt = $pdo->prepare("
                SELECT user_id, user_name, user_email, user_password, user_role
                FROM users
                WHERE user_email = ?
            ");
            $stmt->execute([$email]);
            $user = $stmt->fetch();

            if ($user && password_verify($password, $user['user_password'])) {
                session_regenerate_id(true);
                $_SESSION['user_id']    = $user['user_id'];
                $_SESSION['user_name']  = $user['user_name'];
                $_SESSION['user_email'] = $user['user_email'];
                $_SESSION['user_role']  = $user['user_role'];
                $_SESSION['login_time'] = time();

                echo json_encode([
                    'success' => true,
                    'message' => 'Login successful',
                    'user'    => [
                        'User_id'    => $user['user_id'],
                        'User_name'  => $user['user_name'],
                        'User_email' => $user['user_email'],
                        'User_role'  => $user['user_role']
                    ]
                ]);
            } else {
                http_response_code(401);
                echo json_encode(['success' => false, 'message' => 'Invalid email or password']);
            }
        } catch (Exception $e) {
            error_log("Login error: " . $e->getMessage());
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Login failed. Please try again.']);
        }
        exit;
    }

    // ── SIGNUP ────────────────────────────────────────────────────────────────
    if ($action === 'signup') {
        $name     = trim($data['name']     ?? '');
        $email    = trim($data['email']    ?? '');
        $password = $data['password'] ?? '';
        $role     = trim($data['role']     ?? 'Undergraduate Student');

        if (empty($name) || empty($email) || empty($password)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'All fields are required']);
            exit;
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Invalid email format']);
            exit;
        }
        if (strlen($name) < 2 || strlen($name) > 100) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Name must be between 2 and 100 characters']);
            exit;
        }
        if (strlen($password) < 6) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Password must be at least 6 characters']);
            exit;
        }
        if (strlen($password) > 255) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Password is too long']);
            exit;
        }

        try {
            $pdo = getDBConnection();

            // Check if email already exists
            $stmt = $pdo->prepare("SELECT user_id FROM users WHERE user_email = ?");
            $stmt->execute([$email]);
            if ($stmt->fetch()) {
                http_response_code(409);
                echo json_encode(['success' => false, 'message' => 'Email already registered']);
                exit;
            }

            // Insert new user
            $password_hash = password_hash($password, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare("
                INSERT INTO users (user_name, user_email, user_password, user_role)
                VALUES (?, ?, ?, ?)
            ");
            $stmt->execute([$name, $email, $password_hash, $role]);
            $user_id = (int)$pdo->lastInsertId();

            session_regenerate_id(true);
            $_SESSION['user_id']    = $user_id;
            $_SESSION['user_name']  = $name;
            $_SESSION['user_email'] = $email;
            $_SESSION['user_role']  = $role;
            $_SESSION['login_time'] = time();

            echo json_encode([
                'success' => true,
                'message' => 'Account created successfully',
                'user'    => [
                    'User_id'    => $user_id,
                    'User_name'  => $name,
                    'User_email' => $email,
                    'User_role'  => $role
                ]
            ]);
        } catch (Exception $e) {
            error_log("Signup error: " . $e->getMessage());
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Registration failed. Please try again.']);
        }
        exit;
    }

    // ── LOGOUT ────────────────────────────────────────────────────────────────
    if ($action === 'logout') {
        $_SESSION = [];
        if (isset($_COOKIE[session_name()])) {
            setcookie(session_name(), '', time() - 3600, '/');
        }
        session_destroy();
        echo json_encode(['success' => true, 'message' => 'Logged out successfully']);
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid action']);
    exit;
}

// ═══════════════════════ GET ═════════════════════════════════════════════════
if ($method === 'GET') {
    if (isset($_SESSION['login_time']) && (time() - $_SESSION['login_time'] > 86400)) {
        session_destroy();
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Session expired']);
        exit;
    }

    if (isset($_SESSION['user_id'])) {
        $_SESSION['last_activity'] = time();
        echo json_encode([
            'success' => true,
            'user'    => [
                'User_id'    => $_SESSION['user_id'],
                'User_name'  => $_SESSION['user_name'],
                'User_email' => $_SESSION['user_email'],
                'User_role'  => $_SESSION['user_role']
            ]
        ]);
    } else {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Not logged in']);
    }
    exit;
}

http_response_code(405);
echo json_encode(['success' => false, 'message' => 'Method not allowed']);
?>
