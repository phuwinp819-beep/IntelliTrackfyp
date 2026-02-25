<?php
// This file has been deprecated to avoid duplicate AI logic
// All AI insights are now handled by /api/AI.php
// Redirecting to maintain backward compatibility

session_start();
header('Content-Type: application/json');

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Unauthorized']);
    exit;
}

// Redirect to the unified AI endpoint
header('Location: ../api/AI.php');
exit;
?>