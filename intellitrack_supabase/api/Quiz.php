<?php
session_start();
header('Content-Type: application/json');
require_once __DIR__ . '/../config/database.php';

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}

$method  = $_SERVER['REQUEST_METHOD'];
$user_id = (int)$_SESSION['user_id'];

// Quiz questions database (unchanged)
$quiz_questions = [
    'Mathematics' => [
        ['question' => 'What is the derivative of x²?',            'options' => ['2x','x','2x²','x²'],                                   'correct' => 0],
        ['question' => 'What is the value of π (pi) approximately?','options' => ['3.12','3.14','3.16','3.18'],                           'correct' => 1],
        ['question' => 'What is 15% of 200?',                       'options' => ['25','30','35','40'],                                   'correct' => 1],
        ['question' => 'What is the square root of 144?',           'options' => ['10','11','12','13'],                                   'correct' => 2],
        ['question' => 'If x + 5 = 12, what is x?',                'options' => ['5','6','7','8'],                                       'correct' => 2],
    ],
    'Biology' => [
        ['question' => 'What is the powerhouse of the cell?',                           'options' => ['Nucleus','Mitochondria','Ribosome','Chloroplast'],        'correct' => 1],
        ['question' => 'What is the process by which plants make food?',                'options' => ['Respiration','Digestion','Photosynthesis','Fermentation'], 'correct' => 2],
        ['question' => 'How many chromosomes do humans have?',                          'options' => ['23','42','46','48'],                                       'correct' => 2],
        ['question' => 'What is the largest organ in the human body?',                  'options' => ['Heart','Liver','Brain','Skin'],                            'correct' => 3],
        ['question' => 'What is DNA an abbreviation for?',                              'options' => ['Deoxyribonucleic Acid','Diribonucleic Acid','Deoxyribose Acid','Dioxynucleic Acid'], 'correct' => 0],
    ],
    'Chemistry' => [
        ['question' => 'What is the chemical symbol for water?',          'options' => ['H2O','O2','CO2','H2O2'],              'correct' => 0],
        ['question' => 'What is the atomic number of Carbon?',            'options' => ['4','6','8','12'],                     'correct' => 1],
        ['question' => 'What is the pH of pure water?',                   'options' => ['5','6','7','8'],                      'correct' => 2],
        ['question' => 'Which gas do plants absorb from the atmosphere?', 'options' => ['Oxygen','Nitrogen','Carbon Dioxide','Hydrogen'], 'correct' => 2],
        ['question' => 'What is table salt chemically known as?',         'options' => ['NaCl','KCl','CaCl2','MgCl2'],         'correct' => 0],
    ],
    'Physics' => [
        ['question' => 'What is the speed of light?',                                                    'options' => ['3 × 10⁸ m/s','3 × 10⁶ m/s','3 × 10⁷ m/s','3 × 10⁹ m/s'], 'correct' => 0],
        ['question' => 'What is the formula for kinetic energy?',                                        'options' => ['mgh','½mv²','mv','ma'],                                      'correct' => 1],
        ['question' => 'What is the unit of force?',                                                     'options' => ['Joule','Watt','Newton','Pascal'],                             'correct' => 2],
        ['question' => 'What law states that every action has an equal and opposite reaction?',           'options' => ['First Law','Second Law','Third Law','Law of Gravity'],        'correct' => 2],
        ['question' => 'What is the acceleration due to gravity on Earth?',                              'options' => ['8.8 m/s²','9.8 m/s²','10.8 m/s²','11.8 m/s²'],              'correct' => 1],
    ],
    'English' => [
        ['question' => 'What is a noun?',                             'options' => ['Action word','Describing word','Person, place, or thing','Connecting word'], 'correct' => 2],
        ['question' => 'What is the past tense of "go"?',            'options' => ['Goed','Went','Gone','Going'],                                                'correct' => 1],
        ['question' => 'Which of these is a synonym for "happy"?',   'options' => ['Sad','Joyful','Angry','Tired'],                                              'correct' => 1],
        ['question' => 'What is an adjective?',                       'options' => ['Describes a noun','Describes a verb','Connects sentences','Shows action'],  'correct' => 0],
        ['question' => 'What punctuation ends a question?',           'options' => ['Period','Exclamation mark','Question mark','Comma'],                        'correct' => 2],
    ],
    'History' => [
        ['question' => 'In which year did World War II end?',          'options' => ['1943','1944','1945','1946'],                              'correct' => 2],
        ['question' => 'Who was the first President of the United States?', 'options' => ['Thomas Jefferson','George Washington','John Adams','Benjamin Franklin'], 'correct' => 1],
        ['question' => 'What year did the Titanic sink?',              'options' => ['1910','1911','1912','1913'],                              'correct' => 2],
        ['question' => 'Which civilization built the pyramids?',       'options' => ['Greeks','Romans','Egyptians','Mayans'],                   'correct' => 2],
        ['question' => 'In what year did man first land on the moon?', 'options' => ['1965','1967','1969','1971'],                              'correct' => 2],
    ],
];

// ─── GET ──────────────────────────────────────────────────────────────────────
if ($method === 'GET') {
    $action = $_GET['action'] ?? '';

    if ($action === 'questions') {
        $subject = $_GET['subject'] ?? '';
        if (empty($subject)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Subject parameter is required']);
            exit;
        }
        if (!isset($quiz_questions[$subject])) {
            http_response_code(404);
            echo json_encode([
                'success' => false,
                'message' => 'Invalid subject. Available: ' . implode(', ', array_keys($quiz_questions))
            ]);
            exit;
        }
        echo json_encode([
            'success'         => true,
            'subject'         => $subject,
            'questions'       => $quiz_questions[$subject],
            'total_questions' => count($quiz_questions[$subject])
        ]);
        exit;
    }

    if ($action === 'history') {
        try {
            $pdo  = getDBConnection();
            $stmt = $pdo->prepare("
                SELECT
                    subject,
                    score,
                    TO_CHAR(attempt_date, 'YYYY-MM-DD HH24:MI') AS attempt_date
                FROM quiz_results
                WHERE user_id = ?
                ORDER BY attempt_date DESC
                LIMIT 10
            ");
            $stmt->execute([$user_id]);
            $history = [];
            while ($row = $stmt->fetch()) {
                $history[] = [
                    'Subject'      => $row['subject'],
                    'Score'        => (int)$row['score'],
                    'attempt_date' => $row['attempt_date']
                ];
            }
            echo json_encode([
                'success'       => true,
                'history'       => $history,
                'total_records' => count($history)
            ]);
        } catch (Exception $e) {
            error_log("Quiz history error: " . $e->getMessage());
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Error loading quiz history. Please try again.']);
        }
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid action. Use "questions" or "history".']);
    exit;
}

// ─── POST ─────────────────────────────────────────────────────────────────────
if ($method === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid JSON data']);
        exit;
    }

    $action = $data['action'] ?? '';

    if ($action === 'submit') {
        $subject = $data['subject'] ?? '';
        $score   = $data['score']   ?? null;

        if (empty($subject)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Subject is required']);
            exit;
        }
        if ($score === null || !is_numeric($score)) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid score is required']);
            exit;
        }
        $score = (int)$score;
        if ($score < 0 || $score > 100) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Score must be between 0 and 100']);
            exit;
        }

        try {
            $pdo  = getDBConnection();
            $stmt = $pdo->prepare("
                INSERT INTO quiz_results (user_id, subject, score, attempt_date)
                VALUES (?, ?, ?, NOW())
            ");
            $stmt->execute([$user_id, $subject, $score]);
            $quiz_id = (int)$pdo->lastInsertId();

            echo json_encode([
                'success' => true,
                'message' => 'Quiz result saved successfully',
                'data'    => ['quiz_id' => $quiz_id, 'score' => $score, 'subject' => $subject]
            ]);
        } catch (Exception $e) {
            error_log("Quiz submit error: " . $e->getMessage());
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Failed to save quiz result. Please try again.']);
        }
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid action. Use "submit".']);
    exit;
}

http_response_code(405);
echo json_encode(['success' => false, 'message' => 'Method not allowed. Use GET or POST.']);
?>
