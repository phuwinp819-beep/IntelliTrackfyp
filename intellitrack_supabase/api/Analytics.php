<?php
session_start();
header('Content-Type: application/json');
require_once __DIR__ . '/../config/database.php';

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Not logged in']);
    exit;
}

$user_id = (int)$_SESSION['user_id'];

try {
    $pdo = getDBConnection();

    // 1. NFC item frequency (last 30 days)
    $stmt = $pdo->prepare("
        SELECT i.subject, COUNT(si.scan_item_id) AS scan_count
        FROM items i
        LEFT JOIN scan_items si ON i.item_id = si.item_id
        LEFT JOIN scan_logs sl  ON si.scan_id = sl.scan_id
        WHERE i.user_id = ? AND sl.scan_time >= NOW() - INTERVAL '30 days'
        GROUP BY i.subject
        HAVING COUNT(si.scan_item_id) > 0
        ORDER BY scan_count DESC
    ");
    $stmt->execute([$user_id]);
    $nfc_frequency = [];
    while ($row = $stmt->fetch()) {
        $nfc_frequency[] = [
            'subject'    => $row['subject'],
            'scan_count' => (int)$row['scan_count']
        ];
    }

    // 2. Study efficiency (last 7 days)
    $efficiency_data = [];
    for ($i = 6; $i >= 0; $i--) {
        $date         = date('Y-m-d', strtotime("-$i days"));
        $display_date = date('m/d', strtotime("-$i days"));

        $stmt = $pdo->prepare("
            SELECT COALESCE(SUM(duration_minutes), 0) AS total_minutes
            FROM session_logs
            WHERE user_id = ? AND start_time::date = ?
        ");
        $stmt->execute([$user_id, $date]);
        $study_minutes = (int)$stmt->fetch()['total_minutes'];

        $stmt = $pdo->prepare("
            SELECT COALESCE(AVG(score), 0) AS avg_score, COUNT(*) AS quiz_count
            FROM quiz_results
            WHERE user_id = ? AND attempt_date::date = ?
        ");
        $stmt->execute([$user_id, $date]);
        $quiz_row   = $stmt->fetch();
        $avg_score  = (float)$quiz_row['avg_score'];
        $quiz_count = (int)$quiz_row['quiz_count'];

        $efficiency_score = 0;
        if ($study_minutes > 0 && $quiz_count > 0) {
            $time_factor = ($study_minutes >= 60 && $study_minutes <= 120)
                ? 1.0
                : ($study_minutes < 60
                    ? $study_minutes / 60
                    : max(0.7, 1.0 - (($study_minutes - 120) / 300)));
            $efficiency_score = $avg_score * $time_factor;
        } elseif ($study_minutes > 0) {
            $efficiency_score = min(60, $study_minutes / 2);
        } elseif ($quiz_count > 0) {
            $efficiency_score = $avg_score * 0.6;
        }

        $efficiency_data[] = [
            'date'             => $display_date,
            'efficiency_score' => round($efficiency_score, 1),
            'study_minutes'    => $study_minutes,
            'quiz_score'       => round($avg_score, 1)
        ];
    }

    // 3. Detailed session logs (last 20)
    $stmt = $pdo->prepare("
        SELECT
            TO_CHAR(start_time, 'MM/DD/YYYY') AS date,
            subject,
            duration_minutes,
            CASE WHEN end_time IS NOT NULL THEN 'COMPLETED' ELSE 'IN PROGRESS' END AS status
        FROM session_logs
        WHERE user_id = ?
        ORDER BY start_time DESC
        LIMIT 20
    ");
    $stmt->execute([$user_id]);
    $session_logs = $stmt->fetchAll();

    // 4. Week-over-week comparison
    $current_week_start = date('Y-m-d', strtotime('monday this week'));
    $last_week_start    = date('Y-m-d', strtotime('monday last week'));
    $last_week_end      = date('Y-m-d', strtotime('sunday last week'));

    $stmt = $pdo->prepare("
        SELECT COALESCE(SUM(duration_minutes), 0) AS total_minutes
        FROM session_logs
        WHERE user_id = ? AND start_time::date >= ?
    ");
    $stmt->execute([$user_id, $current_week_start]);
    $current_week_minutes = (int)$stmt->fetch()['total_minutes'];

    $stmt = $pdo->prepare("
        SELECT COALESCE(SUM(duration_minutes), 0) AS total_minutes
        FROM session_logs
        WHERE user_id = ? AND start_time::date BETWEEN ? AND ?
    ");
    $stmt->execute([$user_id, $last_week_start, $last_week_end]);
    $last_week_minutes = (int)$stmt->fetch()['total_minutes'];

    $wow_change = 0;
    if ($last_week_minutes > 0) {
        $wow_change = (($current_week_minutes - $last_week_minutes) / $last_week_minutes) * 100;
    } elseif ($current_week_minutes > 0) {
        $wow_change = 100;
    }

    // 5. Subject-wise efficiency (last 30 days)
    $stmt = $pdo->prepare("
        SELECT
            sl.subject,
            SUM(sl.duration_minutes)    AS total_study_time,
            AVG(qr.score)               AS avg_quiz_score,
            COUNT(DISTINCT qr.quiz_result_id) AS quiz_count
        FROM session_logs sl
        LEFT JOIN quiz_results qr ON sl.subject = qr.subject AND sl.user_id = qr.user_id
        WHERE sl.user_id = ? AND sl.start_time >= NOW() - INTERVAL '30 days'
        GROUP BY sl.subject
        HAVING SUM(sl.duration_minutes) > 0
    ");
    $stmt->execute([$user_id]);
    $subject_efficiency = [];
    while ($row = $stmt->fetch()) {
        $study_hours = $row['total_study_time'] / 60;
        $quiz_score  = $row['avg_quiz_score'] ?: 0;
        $efficiency  = $study_hours > 0 ? min(100, ($quiz_score / $study_hours) * 1.5) : 0;

        $subject_efficiency[] = [
            'subject'    => $row['subject'],
            'efficiency' => round($efficiency, 1),
            'study_time' => round($study_hours, 1),
            'quiz_score' => round($quiz_score, 1),
            'quiz_count' => (int)$row['quiz_count']
        ];
    }
    usort($subject_efficiency, fn($a, $b) => $b['efficiency'] - $a['efficiency']);

    echo json_encode([
        'success' => true,
        'data'    => [
            'nfc_frequency'      => $nfc_frequency,
            'efficiency_data'    => $efficiency_data,
            'session_logs'       => $session_logs,
            'comparative'        => [
                'current_week_minutes'  => $current_week_minutes,
                'last_week_minutes'     => $last_week_minutes,
                'week_over_week_change' => round($wow_change, 1)
            ],
            'subject_efficiency' => $subject_efficiency
        ]
    ]);

} catch (Exception $e) {
    error_log("Analytics error: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Error loading analytics data. Please try again.']);
}
?>
