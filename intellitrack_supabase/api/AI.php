<?php
/**
 * AI Dashboard Insights API
 */
session_start();
header('Content-Type: application/json');
require_once __DIR__ . '/../config/database.php';

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Not authenticated']);
    exit;
}

$user_id = (int)$_SESSION['user_id'];

try {
    $pdo      = getDBConnection();
    $insights = generateDashboardInsights($pdo, $user_id);
    echo json_encode(['success' => true, 'data' => $insights]);
} catch (Exception $e) {
    error_log("AI Dashboard error: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Failed to load AI insights', 'error' => $e->getMessage()]);
}

// ── MAIN ──────────────────────────────────────────────────────────────────────

function generateDashboardInsights(PDO $pdo, int $user_id): array {
    $quiz_data  = getQuizData($pdo, $user_id);
    $study_data = getStudyData($pdo, $user_id);

    $total_quizzes    = count($quiz_data['all_quizzes']);
    $total_study_time = array_sum(array_column($study_data['sessions'], 'duration_minutes'));
    $components       = calculateComponents($quiz_data, $study_data);

    $weights  = ['quiz' => 40, 'consistency' => 30, 'diversity' => 15, 'balance' => 15];
    $accuracy =
        ($components['quiz_performance'] * $weights['quiz']        / 100) +
        ($components['consistency']      * $weights['consistency'] / 100) +
        ($components['diversity']        * $weights['diversity']   / 100) +
        ($components['balance']          * $weights['balance']     / 100);

    return [
        'accuracy'   => round($accuracy, 1),
        'components' => [
            'quiz_performance' => round($components['quiz_performance'], 1),
            'consistency'      => round($components['consistency'], 1),
            'diversity'        => round($components['diversity'], 1),
            'balance'          => round($components['balance'], 1),
        ],
        'weights'         => $weights,
        'predictions'     => generatePredictions($quiz_data),
        'recommendations' => generateRecommendations($quiz_data, $study_data, $components),
        'goals'           => generateSmartGoals($quiz_data, $study_data, $components),
        'insights'        => generateInsights($quiz_data, $study_data, $components),
        'metadata'        => [
            'total_quizzes'    => $total_quizzes,
            'total_study_time' => $total_study_time,
            'avg_score'        => $quiz_data['avg_score'],
            'subjects_count'   => count($quiz_data['by_subject']),
        ],
    ];
}

function getQuizData(PDO $pdo, int $user_id): array {
    $data = ['all_quizzes' => [], 'by_subject' => [], 'avg_score' => 0, 'recent_trend' => []];

    $stmt = $pdo->prepare("
        SELECT quiz_result_id, subject, score, attempt_date
        FROM quiz_results WHERE user_id = ? ORDER BY attempt_date DESC
    ");
    $stmt->execute([$user_id]);
    $data['all_quizzes'] = $stmt->fetchAll();

    if (empty($data['all_quizzes'])) return $data;

    $data['avg_score'] = array_sum(array_column($data['all_quizzes'], 'score')) / count($data['all_quizzes']);

    $stmt = $pdo->prepare("
        SELECT subject, AVG(score) AS avg_score, COUNT(*) AS count,
               MAX(score) AS best, MIN(score) AS worst
        FROM quiz_results WHERE user_id = ? GROUP BY subject
    ");
    $stmt->execute([$user_id]);
    while ($row = $stmt->fetch()) {
        $data['by_subject'][$row['subject']] = $row;
    }

    $stmt = $pdo->prepare("
        SELECT attempt_date::date AS date, AVG(score) AS avg_score
        FROM quiz_results
        WHERE user_id = ? AND attempt_date >= NOW() - INTERVAL '7 days'
        GROUP BY attempt_date::date ORDER BY date ASC
    ");
    $stmt->execute([$user_id]);
    $data['recent_trend'] = $stmt->fetchAll();

    return $data;
}

function getStudyData(PDO $pdo, int $user_id): array {
    $data = ['sessions' => [], 'by_subject' => [], 'recent_days' => []];

    $stmt = $pdo->prepare("
        SELECT session_id, subject, duration_minutes, start_time
        FROM session_logs WHERE user_id = ? ORDER BY start_time DESC
    ");
    $stmt->execute([$user_id]);
    $data['sessions'] = $stmt->fetchAll();

    if (empty($data['sessions'])) return $data;

    $stmt = $pdo->prepare("
        SELECT subject, SUM(duration_minutes) AS total_time, COUNT(*) AS session_count
        FROM session_logs WHERE user_id = ? GROUP BY subject
    ");
    $stmt->execute([$user_id]);
    while ($row = $stmt->fetch()) {
        $data['by_subject'][$row['subject']] = $row;
    }

    $stmt = $pdo->prepare("
        SELECT start_time::date AS date, SUM(duration_minutes) AS total_minutes
        FROM session_logs
        WHERE user_id = ? AND start_time >= NOW() - INTERVAL '7 days'
        GROUP BY start_time::date ORDER BY date ASC
    ");
    $stmt->execute([$user_id]);
    $data['recent_days'] = $stmt->fetchAll();

    return $data;
}

function calculateComponents(array $quiz_data, array $study_data): array {
    $components = ['quiz_performance' => 0, 'consistency' => 0, 'diversity' => 0, 'balance' => 0];

    $components['quiz_performance'] = $quiz_data['avg_score'] ?? 0;
    $components['consistency']      = min(100, (count($study_data['recent_days']) / 7) * 100);
    $subjects_count                 = max(count($quiz_data['by_subject']), count($study_data['by_subject']));
    $components['diversity']        = min(100, ($subjects_count / 5) * 100);

    if (!empty($study_data['by_subject'])) {
        $times    = array_column($study_data['by_subject'], 'total_time');
        $avg_time = array_sum($times) / count($times);
        $variance = 0;
        foreach ($times as $t) $variance += pow($t - $avg_time, 2);
        $std_dev  = sqrt($variance / count($times));
        $cv       = $avg_time > 0 ? ($std_dev / $avg_time) : 1;
        $components['balance'] = max(0, 100 - ($cv * 50));
    }

    return $components;
}

function generatePredictions(array $quiz_data): array {
    $predictions = [];
    $trend       = $quiz_data['recent_trend'];

    for ($i = -6; $i <= 0; $i++) {
        $date   = date('D', strtotime("$i days"));
        $actual = null;
        foreach ($trend as $day) {
            if (date('D', strtotime($day['date'])) === $date) {
                $actual = round($day['avg_score']);
                break;
            }
        }
        $predictions[] = ['day' => $date, 'actual' => $actual, 'predicted' => null];
    }

    $avg_score       = $quiz_data['avg_score'];
    $trend_direction = 0;
    if (count($trend) >= 2) {
        $trend_direction = ($trend[count($trend)-1]['avg_score'] - $trend[0]['avg_score']) / count($trend);
    }

    for ($i = 1; $i <= 7; $i++) {
        $predicted   = max(0, min(100, $avg_score + ($trend_direction * $i)));
        $predictions[] = ['day' => date('D', strtotime("+$i days")), 'actual' => null, 'predicted' => round($predicted)];
    }

    return $predictions;
}

function generateRecommendations(array $quiz_data, array $study_data, array $components): array {
    $recommendations = [];
    $weak_subjects   = [];

    foreach ($quiz_data['by_subject'] as $subject => $d) {
        if ($d['avg_score'] < 60) $weak_subjects[] = ['subject' => $subject, 'score' => $d['avg_score']];
    }
    usort($weak_subjects, fn($a, $b) => $a['score'] <=> $b['score']);

    if (!empty($weak_subjects)) {
        $s = $weak_subjects[0]['subject'];
        $recommendations[] = [
            'priority' => 'high', 'title' => "Boost Your {$s} Performance",
            'description'  => "Your {$s} average is " . round($weak_subjects[0]['score']) . "%. Dedicate 30-45 minutes daily using active recall.",
            'action_text' => "Practice {$s}", 'action_type' => 'quiz', 'subject' => $s
        ];
    }
    if ($components['consistency'] < 70) {
        $recommendations[] = [
            'priority' => 'medium', 'title' => 'Improve Study Consistency',
            'description' => "You've studied " . count($study_data['recent_days']) . " out of 7 days. Aim for daily 25-minute sessions.",
            'action_text' => 'Start Study Session', 'action_type' => 'study', 'subject' => ''
        ];
    }
    if ($components['diversity'] < 60) {
        $recommendations[] = [
            'priority' => 'low', 'title' => 'Explore More Subjects',
            'description' => 'Broaden your learning by taking quizzes in different subjects.',
            'action_text' => 'Browse Subjects', 'action_type' => 'quiz', 'subject' => ''
        ];
    }
    if (empty($recommendations)) {
        $recommendations[] = [
            'priority' => 'low', 'title' => 'Maintain Your Momentum',
            'description' => 'Excellent work! Keep up your consistent study habits.',
            'action_text' => 'Take Quiz', 'action_type' => 'quiz', 'subject' => ''
        ];
    }
    return $recommendations;
}

function generateSmartGoals(array $quiz_data, array $study_data, array $components): array {
    $goals        = [];
    $total_quizzes = count($quiz_data['all_quizzes']);
    $avg_score     = $quiz_data['avg_score'];

    if ($total_quizzes > 0) {
        $target   = max(20, ceil($total_quizzes / 10) * 10 + 10);
        $goals[]  = ['icon' => '🎯', 'title' => "Complete {$target} Quizzes",
                     'description' => "{$total_quizzes} completed so far",
                     'progress' => round(min(100, ($total_quizzes / $target) * 100))];
    }
    if ($avg_score < 90) {
        $target  = min(100, ceil($avg_score / 10) * 10 + 10);
        $goals[] = ['icon' => '📈', 'title' => "Reach {$target}% Average",
                    'description' => 'Currently at ' . round($avg_score) . '%',
                    'progress' => round(min(100, ($avg_score / $target) * 100))];
    }
    $recent_days = count($study_data['recent_days']);
    $goals[]     = ['icon' => '🔥', 'title' => '7-Day Study Streak',
                    'description' => "{$recent_days} days this week",
                    'progress' => round(($recent_days / 7) * 100)];

    return $goals;
}

function generateInsights(array $quiz_data, array $study_data, array $components): array {
    $insights  = [];
    $avg_score = $quiz_data['avg_score'];

    if ($avg_score >= 80) {
        $insights[] = ['type' => 'success', 'title' => 'Outstanding Performance',
            'description' => "You're scoring " . round($avg_score) . "% – keep challenging yourself!"];
    } elseif ($avg_score >= 60) {
        $insights[] = ['type' => 'improvement', 'title' => 'Solid Progress Detected',
            'description' => "With a " . round($avg_score) . "% average, focus on weak subjects to break 80%."];
    } else {
        $insights[] = ['type' => 'warning', 'title' => 'Growth Opportunity',
            'description' => "Average: " . round($avg_score) . "%. Let's build a targeted study plan."];
    }
    if ($components['consistency'] >= 80) {
        $insights[] = ['type' => 'success', 'title' => 'Excellent Study Consistency',
            'description' => 'Your regular habits are setting you up for long-term success.'];
    } elseif ($components['consistency'] < 50) {
        $insights[] = ['type' => 'improvement', 'title' => 'Consistency Opportunity',
            'description' => 'Try 20 minutes daily instead of marathon sessions once a week.'];
    }
    $subject_count = count($quiz_data['by_subject']);
    if ($subject_count >= 4) {
        $insights[] = ['type' => 'success', 'title' => 'Well-Rounded Learning',
            'description' => "You're practising {$subject_count} subjects – great diversity!"];
    }
    return $insights;
}
?>
