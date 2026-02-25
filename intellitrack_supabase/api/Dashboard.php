<?php
session_start();
header('Content-Type: application/json');
require_once __DIR__ . '/../config/database.php';

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Not authenticated']);
    exit;
}

$user_id = (int)$_SESSION['user_id'];
$method  = $_SERVER['REQUEST_METHOD'];

// ─── POST: log a study session ────────────────────────────────────────────────
if ($method === 'POST') {
    $data   = json_decode(file_get_contents('php://input'), true);
    $action = $data['action'] ?? '';

    if ($action === 'log_session') {
        $subject   = trim($data['subject'] ?? '');
        $duration  = (int)($data['duration_minutes'] ?? 0);
        $start_raw = $data['start_time'] ?? '';

        if (empty($subject)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Subject is required']);
            exit;
        }
        if ($duration < 1 || $duration > 1440) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Duration must be 1–1440 minutes']);
            exit;
        }

        $start_time = $start_raw ? date('Y-m-d H:i:s', strtotime($start_raw)) : date('Y-m-d H:i:s');
        $end_time   = date('Y-m-d H:i:s', strtotime($start_time) + $duration * 60);

        try {
            $pdo  = getDBConnection();
            $stmt = $pdo->prepare("
                INSERT INTO session_logs (user_id, subject, start_time, end_time, duration_minutes)
                VALUES (?, ?, ?, ?, ?)
            ");
            $stmt->execute([$user_id, $subject, $start_time, $end_time, $duration]);
            echo json_encode(['success' => true, 'message' => 'Session logged successfully']);
        } catch (Exception $e) {
            error_log("Log session error: " . $e->getMessage());
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Failed to log session. Please try again.']);
        }
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid action']);
    exit;
}

// ─── GET: dashboard data ──────────────────────────────────────────────────────
try {
    $pdo = getDBConnection();

    // Most studied subject
    $stmt = $pdo->prepare("
        SELECT subject, SUM(duration_minutes) AS total_minutes
        FROM session_logs
        WHERE user_id = ? AND subject IS NOT NULL AND subject <> ''
        GROUP BY subject
        ORDER BY total_minutes DESC
        LIMIT 1
    ");
    $stmt->execute([$user_id]);
    $most_studied = $stmt->fetch() ?: ['subject' => 'N/A', 'total_minutes' => 0];

    // Least studied subject
    $stmt = $pdo->prepare("
        SELECT subject, SUM(duration_minutes) AS total_minutes
        FROM session_logs
        WHERE user_id = ? AND subject IS NOT NULL AND subject <> ''
        GROUP BY subject
        ORDER BY total_minutes ASC
        LIMIT 1
    ");
    $stmt->execute([$user_id]);
    $least_studied = $stmt->fetch() ?: ['subject' => 'N/A', 'total_minutes' => 0];

    // Today's study time
    $stmt = $pdo->prepare("
        SELECT COALESCE(SUM(duration_minutes), 0) AS total_minutes
        FROM session_logs
        WHERE user_id = ? AND start_time::date = CURRENT_DATE
    ");
    $stmt->execute([$user_id]);
    $today_time = $stmt->fetch();

    // Latest quizzes (last 5)
    $stmt = $pdo->prepare("
        SELECT subject, score, TO_CHAR(attempt_date, 'YYYY-MM-DD') AS date
        FROM quiz_results
        WHERE user_id = ?
        ORDER BY attempt_date DESC
        LIMIT 5
    ");
    $stmt->execute([$user_id]);
    $latest_quizzes = [];
    while ($row = $stmt->fetch()) {
        $latest_quizzes[] = [
            'Subject' => $row['subject'],
            'Score'   => (int)$row['score'],
            'date'    => $row['date']
        ];
    }

    // Study trend (last 7 days)
    $study_trend = [];
    for ($i = 6; $i >= 0; $i--) {
        $date = date('Y-m-d', strtotime("-$i days"));
        $stmt = $pdo->prepare("
            SELECT COALESCE(SUM(duration_minutes), 0) AS total_minutes
            FROM session_logs
            WHERE user_id = ? AND start_time::date = ?
        ");
        $stmt->execute([$user_id, $date]);
        $day_data = $stmt->fetch();
        $study_trend[] = [
            'date'          => $date,
            'total_minutes' => (int)$day_data['total_minutes']
        ];
    }

    // Subject distribution
    $stmt = $pdo->prepare("
        SELECT subject, SUM(duration_minutes) AS total_minutes
        FROM session_logs
        WHERE user_id = ? AND subject IS NOT NULL AND subject <> ''
        GROUP BY subject
        ORDER BY total_minutes DESC
    ");
    $stmt->execute([$user_id]);
    $subject_distribution = $stmt->fetchAll();
    $total_all = array_sum(array_column($subject_distribution, 'total_minutes'));

    foreach ($subject_distribution as &$subject) {
        $subject['percentage']    = $total_all > 0
            ? round(($subject['total_minutes'] / $total_all) * 100, 1)
            : 0;
        $subject['total_minutes'] = (int)$subject['total_minutes'];
    }
    unset($subject);

    // Detailed session logs (last 10)
    $stmt = $pdo->prepare("
        SELECT
            TO_CHAR(start_time, 'YYYY-MM-DD HH24:MI') AS date,
            subject,
            duration_minutes,
            CASE
                WHEN end_time IS NOT NULL AND duration_minutes >= 60 THEN 'Excellent'
                WHEN end_time IS NOT NULL AND duration_minutes >= 30 THEN 'Good'
                WHEN end_time IS NOT NULL THEN 'Short'
                ELSE 'In Progress'
            END AS status
        FROM session_logs
        WHERE user_id = ?
        ORDER BY start_time DESC
        LIMIT 10
    ");
    $stmt->execute([$user_id]);
    $session_logs = [];
    while ($row = $stmt->fetch()) {
        $session_logs[] = [
            'date'             => $row['date'],
            'Subject'          => $row['subject'],
            'Duration_minutes' => (int)$row['duration_minutes'],
            'status'           => $row['status']
        ];
    }

    // Total session count
    $stmt = $pdo->prepare("SELECT COUNT(*) AS session_count FROM session_logs WHERE user_id = ?");
    $stmt->execute([$user_id]);
    $total_sessions = (int)$stmt->fetch()['session_count'];

    echo json_encode([
        'success' => true,
        'data'    => [
            'most_studied'         => $most_studied,
            'least_studied'        => $least_studied,
            'today_minutes'        => (int)$today_time['total_minutes'],
            'latest_quizzes'       => $latest_quizzes,
            'study_trend'          => $study_trend,
            'subject_distribution' => $subject_distribution,
            'session_logs'         => $session_logs,
            'summary'              => [
                'total_study_time' => $total_all,
                'total_subjects'   => count($subject_distribution),
                'total_sessions'   => $total_sessions
            ]
        ]
    ]);

} catch (Exception $e) {
    error_log("Dashboard error: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Error loading dashboard data. Please try again.']);
}
?>
