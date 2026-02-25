<?php
/**
 * AI Coach Chat – PDO / PostgreSQL version
 * Pattern-matching intelligence, no external API calls.
 */

while (ob_get_level() > 0) { ob_end_clean(); }
ob_implicit_flush(true);
set_time_limit(120);

session_start();

header('Content-Type: text/event-stream');
header('Cache-Control: no-cache');
header('Connection: keep-alive');
header('X-Accel-Buffering: no');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

function sendError($msg)    { echo "data: " . json_encode(['type' => 'error',   'error'   => $msg]) . "\n\n"; flush(); }
function sendChunk($content){ echo "data: " . json_encode(['type' => 'chunk',   'content' => $content]) . "\n\n"; flush(); }
function sendComplete()     { echo "data: " . json_encode(['type' => 'complete']) . "\n\n"; echo "data: [DONE]\n\n"; flush(); }

$user_id   = isset($_SESSION['user_id']) ? (int)$_SESSION['user_id'] : null;
$demo_mode = ($user_id === null);

$data         = json_decode(file_get_contents('php://input'), true);
$user_message = trim($data['message'] ?? '');

if (json_last_error() !== JSON_ERROR_NONE) { sendError('Invalid JSON payload.'); exit; }
if ($user_message === '')                  { sendError('Message is required.');   exit; }

try {
    if (!$demo_mode) {
        require_once __DIR__ . '/../config/database.php';
        $pdo          = getDBConnection();
        $user_context = gatherUserContext($pdo, $user_id);
        $query_id     = logUserQuery($pdo, $user_id, $user_message);
    } else {
        $pdo          = null;
        $user_context = getDemoContext();
        $query_id     = null;
    }

    $response = generateIntelligentResponse($user_message, $user_context);
    streamResponse($response);

    if (!$demo_mode && $query_id && $pdo) {
        logAIResponse($pdo, $query_id, $response);
    }
} catch (Exception $e) {
    error_log("AI Coach error: " . $e->getMessage());
    sendError('An error occurred: ' . $e->getMessage());
    exit;
}

// ── STREAMING ─────────────────────────────────────────────────────────────────

function streamResponse($response) {
    $words = preg_split('/(\s+)/', $response, -1, PREG_SPLIT_DELIM_CAPTURE);
    foreach ($words as $word) { sendChunk($word); usleep(15000); }
    sendComplete();
}

// ── CONTEXT ───────────────────────────────────────────────────────────────────

function getDemoContext(): array {
    return ['user_info' => ['user_name' => 'Guest', 'user_role' => 'student'],
            'quiz_performance' => [], 'overall_stats' => null,
            'strengths' => [], 'weaknesses' => []];
}

function gatherUserContext(PDO $pdo, int $user_id): array {
    $context = ['user_info' => null, 'quiz_performance' => [], 'overall_stats' => null,
                'strengths' => [], 'weaknesses' => [], 'recent_activity' => []];

    $stmt = $pdo->prepare("SELECT user_name, user_role FROM users WHERE user_id = ?");
    $stmt->execute([$user_id]);
    $context['user_info'] = $stmt->fetch();

    $stmt = $pdo->prepare("
        SELECT subject, COUNT(*) AS quiz_count, AVG(score) AS avg_score,
               MAX(score) AS best_score, MIN(score) AS worst_score,
               MAX(attempt_date) AS last_attempt
        FROM quiz_results WHERE user_id = ? GROUP BY subject ORDER BY avg_score DESC
    ");
    $stmt->execute([$user_id]);
    while ($row = $stmt->fetch()) {
        $context['quiz_performance'][] = $row;
        if ($row['avg_score'] >= 80)      $context['strengths'][]  = $row['subject'];
        elseif ($row['avg_score'] < 60)   $context['weaknesses'][] = $row['subject'];
    }

    $stmt = $pdo->prepare("
        SELECT COUNT(*) AS total_quizzes, AVG(score) AS overall_average,
               MAX(score) AS best_score, MIN(score) AS worst_score,
               COUNT(DISTINCT subject) AS subjects_attempted,
               COUNT(DISTINCT attempt_date::date) AS active_days
        FROM quiz_results WHERE user_id = ?
    ");
    $stmt->execute([$user_id]);
    $context['overall_stats'] = $stmt->fetch();

    $stmt = $pdo->prepare("
        SELECT attempt_date::date AS date, COUNT(*) AS quiz_count, AVG(score) AS avg_score
        FROM quiz_results
        WHERE user_id = ? AND attempt_date >= NOW() - INTERVAL '7 days'
        GROUP BY attempt_date::date ORDER BY date DESC
    ");
    $stmt->execute([$user_id]);
    $context['recent_activity'] = $stmt->fetchAll();

    return $context;
}

// ── RESPONSE GENERATION (logic identical to original) ─────────────────────────

function generateIntelligentResponse($message, $context) {
    $lower         = strtolower($message);
    $user_name     = $context['user_info']['user_name'] ?? $context['user_info']['User_name'] ?? 'Guest';
    $overall_stats = $context['overall_stats'] ?? [];
    $quiz_perf     = $context['quiz_performance'] ?? [];
    $strengths     = $context['strengths'] ?? [];
    $weaknesses    = $context['weaknesses'] ?? [];
    $recent        = $context['recent_activity'] ?? [];
    $total_quizzes = $overall_stats['total_quizzes'] ?? 0;
    $avg_score     = round($overall_stats['overall_average'] ?? 0, 1);
    $variant       = rand(1, 3);

    if (preg_match('/^(hi|hello|hey|sup|greetings)/i', $lower)) {
        $g = ["Hey {$user_name}! 👋 Ready to smash your study goals today?",
              "Hello {$user_name}! 🌟 What would you like to work on?",
              "Hi {$user_name}! 💪 Let's make today count!",
              "What's up {$user_name}! 🚀 I'm here to help you succeed!"];
        return $g[array_rand($g)];
    }
    if (preg_match('/(timetable|schedule|time.*table|study.*plan|plan.*study|create.*plan|daily.*routine)/i', $lower))
        return generatePersonalizedTimetable($user_name, $quiz_perf, $strengths, $weaknesses, $avg_score);
    if (preg_match('/(how.*doing|my.*performance|progress|overall|analyze|summary|report)/i', $lower)) {
        if ($total_quizzes == 0) return "Hey {$user_name}! Take a quiz first, then I can analyze your performance! 📊";
        return generatePerformanceReport($user_name, $overall_stats, $quiz_perf, $strengths, $weaknesses, $recent, $variant);
    }
    if (preg_match('/(recommend|suggest|advice|what.*should|help.*me|improve)/i', $lower))
        return generateRecommendations($user_name, $quiz_perf, $strengths, $weaknesses, $avg_score, $variant);
    if (preg_match('/(motivat|inspire|encourage|give.*up|tired|stress|burnout)/i', $lower))
        return generateMotivation($user_name, $avg_score, $total_quizzes, $variant);
    foreach (['math','english','science','physics','chemistry','biology','history','geography','computer'] as $kw) {
        if (stripos($lower, $kw) !== false) return generateSubjectAnalysis($kw, $quiz_perf, $user_name);
    }
    if (preg_match('/(study.*tip|how.*study|learn.*better|technique|method)/i', $lower))
        return generateStudyTips($user_name, $avg_score);
    if (preg_match('/(goal|target|aim|objective)/i', $lower))
        return generateGoals($user_name, $weaknesses, $avg_score);
    if (preg_match('/(thank|thanks|appreciate)/i', $lower)) {
        $t = ["You're welcome, {$user_name}! 🌟 Keep up the great work!",
              "Happy to help, {$user_name}! 💪 You've got this!",
              "Anytime, {$user_name}! 🚀 Keep crushing it!"];
        return $t[array_rand($t)];
    }
    return generateDefaultHelp($user_name);
}

// ── All helper functions below are identical to the original (logic unchanged) ─

function generatePersonalizedTimetable($user_name,$quiz_perf,$strengths,$weaknesses,$avg_score){
    $daily_hours = $avg_score>=80?2:($avg_score>=60?3:4);
    $focus = $avg_score>=80?"maintaining excellence":"($avg_score>=60?\"consistent improvement\":\"intensive recovery\")";
    $r  = "## 📅 Your Personalized Study Timetable\n\nHey {$user_name}! Based on YOUR data:\n\n";
    $r .= "**📊 Daily Study Time:** {$daily_hours} hours\n\n---\n\n";
    $r .= "### 🌅 MON / WED / FRI — Weak Subjects\n\n";
    if(!empty($weaknesses)){
        $mins = round(($daily_hours*60)/max(count($weaknesses),1)); $t="06:00 AM";
        foreach($weaknesses as $s){ $e=addMinutes($t,$mins); $r.="**{$t} - {$e}** 📚 {$s}\n• Active Recall + Spaced Repetition\n\n"; $t=addMinutes($e,15); }
    } else { $r.="**06:00 AM - 08:00 AM** 📚 General Review\n\n"; }
    $r .= "---\n\n### 🌤️ TUE / THU — Strengths + Quiz Practice\n\n";
    if(!empty($strengths)) $r.="**06:00 AM - 07:30 AM** 🌟 {$strengths[0]}\n• Advanced problems\n\n";
    $r .= "**07:45 AM - 08:45 AM** ✅ Practice Quizzes\n\n---\n\n";
    $r .= "### 🎯 SAT — Comprehensive Review\n\n**09:00 AM - 11:00 AM** 📝 Quiz Marathon\n**11:30 AM - 12:30 PM** 🧠 Mistake Analysis\n\n---\n\n";
    $r .= "### 🌟 SUN — Light Review\n\n**10:00 AM - 11:30 AM** 📊 Week Review + Planning\n\n---\n\n";
    $r .= "### 💡 Pro Tips\n✅ Pomodoro: 25+5 min\n✅ No phone during study\n✅ Sleep 7-8 hrs\n✅ Track on IntelliTrack\n\n";
    if(!empty($weaknesses)) $r.="**🎯 THIS WEEK:** Improve {$weaknesses[0]} by 10%\n\n";
    return $r."Ready to start? Let's go! 🚀";
}

function generatePerformanceReport($user_name,$overall_stats,$quiz_perf,$strengths,$weaknesses,$recent,$variant){
    $avg=$overall_stats['overall_average']??0; $total=$overall_stats['total_quizzes']??0;
    $r="## 📊 {$user_name}'s Performance Report\n\n### 📈 Overall Stats\n";
    $r.="• **Quizzes:** {$total}\n• **Average:** ".round($avg,1)."%\n• **Best:** ".round($overall_stats['best_score']??0,1)."%\n• **Active Days:** ".($overall_stats['active_days']??0)."\n\n";
    if(!empty($quiz_perf)){
        $r.="### 📚 By Subject\n\n";
        foreach(array_slice($quiz_perf,0,5) as $s){
            $e=getPerformanceEmoji($s['avg_score']);
            $r.="**{$e} {$s['subject']}** — ".round($s['avg_score'],1)."% (x{$s['quiz_count']} quizzes)\n";
        }
        $r.="\n";
    }
    if(!empty($strengths)) $r.="### 💪 Strengths\n".implode(", ",$strengths)." ✅\n\n";
    if(!empty($weaknesses)) $r.="### 🎯 Focus Areas\n".implode(", ",$weaknesses)." 📚\n\n";
    return $r;
}

function generateRecommendations($user_name,$quiz_perf,$strengths,$weaknesses,$avg_score,$variant){
    if(empty($quiz_perf)) return "Take some quizzes first, then I can give you specific recommendations! 📚";
    $r="## 💡 Recommendations for {$user_name}\n\n";
    if(!empty($weaknesses)){
        $r.="**1️⃣ Focus on Weak Areas**\n";
        foreach($weaknesses as $s) $r.="• **{$s}:** 30-45 min daily + flashcards + quizzes every 2 days\n";
        $r.="\n";
    }
    $r.="**2️⃣ Study Methods**\n";
    $r.=$avg_score>=80?"• Challenge yourself + Teach others\n\n":"• Active Recall + Spaced Repetition\n\n";
    $r.="**3️⃣ Time Management**\n• Pomodoro: 25 min focus + 5 min break\n• Morning sessions for hard subjects\n\n";
    $r.="### 🎯 This Week\n";
    if(!empty($weaknesses)) $r.="• Improve {$weaknesses[0]} by 10%\n";
    $r.="• 5+ quizzes\n• Study 5+ days\n\n**Let's go! 💪**";
    return $r;
}

function generateMotivation($user_name,$avg_score,$total_quizzes,$variant){
    if($total_quizzes==0) return "Hey {$user_name}! **Every expert started as a beginner.** Take that first quiz! 💪";
    $r="## 💪 You've Got This, {$user_name}!\n\n";
    if($avg_score>=80) $r.="You're scoring **{$avg_score}%** across {$total_quizzes} quizzes — that's SKILL! Keep showing up. 🌟";
    elseif($avg_score>=60) $r.="**{$avg_score}%** is solid progress! You're closer to 80% than you think. Keep pushing! 🚀";
    else $r.="**{$avg_score}%** today — but every expert started here. 30 min daily will change everything. Let's go! 💪";
    return $r;
}

function generateSubjectAnalysis($kw,$quiz_perf,$user_name){
    foreach($quiz_perf as $s){
        if(stripos($s['subject'],$kw)!==false){
            $avg=round($s['avg_score'],1); $best=round($s['best_score'],1); $count=$s['quiz_count'];
            $r="## 📖 {$s['subject']} Analysis\n\n• Average: {$avg}%\n• Best: {$best}%\n• Quizzes: {$count}\n\n";
            if($avg>=80) $r.="✅ Strong! Try advanced problems and teach others.";
            elseif($avg>=60) $r.="📈 40 min daily + 3 tests/week → target 80% in 3-4 weeks.";
            else $r.="🎯 Start with basics, 20-30 min daily. Target 60% in 2 weeks.";
            return $r;
        }
    }
    return "No quiz data for {$kw} yet. Take a quiz in this subject for analysis! 📝";
}

function generateStudyTips($user_name,$avg_score){
    return "## 🧠 Study Techniques for {$user_name}\n\n**1️⃣ Active Recall** — Close notes, test yourself\n**2️⃣ Spaced Repetition** — Review: 1→3→7→14 days\n**3️⃣ Practice Testing** — Simulate exam conditions\n**4️⃣ Pomodoro** — 25 min work + 5 min break\n\n⚡ No phone during study. Sleep 7-8 hrs. Exercise daily.\n\n**Start ONE technique today! 🚀**";
}

function generateGoals($user_name,$weaknesses,$avg_score){
    $r="## 🎯 Goals for {$user_name}\n\n### This Week\n";
    if(!empty($weaknesses)) $r.="• Improve {$weaknesses[0]} by 10%\n";
    $r.="• 5+ quizzes\n• Study 5+ days\n\n### This Month\n";
    $r.=$avg_score>=80?"• Maintain 85%+ across all subjects\n":"• Reach 80% average\n";
    $r.="• 25+ total quizzes\n\n### This Semester\n• Top 20% of class\n• Master all subjects (80%+)\n\n**Goals without action are just wishes. Execute! 💪**";
    return $r;
}

function generateDefaultHelp($user_name){
    return "## 💬 How Can I Help, {$user_name}?\n\n✅ \"How am I doing?\"\n✅ \"Create a study timetable\"\n✅ \"Give me recommendations\"\n✅ \"I need motivation\"\n✅ \"Analyze my Math\"\n✅ \"What are my goals?\"\n\nJust ask! 🚀";
}

function getPerformanceEmoji($score){ return $score>=90?"🌟":($score>=80?"🎯":($score>=70?"📈":($score>=60?"📊":"⚠️"))); }
function addMinutes($time,$minutes){ return date("h:i A", strtotime($time) + ($minutes*60)); }

function logUserQuery(PDO $pdo, int $user_id, string $query): ?int {
    try {
        // Ensure table exists (PostgreSQL syntax)
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS ai_chat_logs (
                id SERIAL PRIMARY KEY,
                user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
                query_text TEXT,
                response_text TEXT,
                query_date TIMESTAMP,
                response_date TIMESTAMP
            )
        ");
        $stmt = $pdo->prepare("INSERT INTO ai_chat_logs (user_id, query_text, query_date) VALUES (?, ?, NOW())");
        $stmt->execute([$user_id, $query]);
        return (int)$pdo->lastInsertId();
    } catch (Exception $e) {
        error_log("Log query error: " . $e->getMessage());
        return null;
    }
}

function logAIResponse(PDO $pdo, ?int $query_id, string $response): void {
    if (!$query_id) return;
    try {
        $stmt = $pdo->prepare("UPDATE ai_chat_logs SET response_text = ?, response_date = NOW() WHERE id = ?");
        $stmt->execute([$response, $query_id]);
    } catch (Exception $e) {
        error_log("Log response error: " . $e->getMessage());
    }
}
?>
