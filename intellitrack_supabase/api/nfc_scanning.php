<?php
header('Content-Type: application/json');
require_once __DIR__ . '/../config/database.php';

$method = $_SERVER['REQUEST_METHOD'];
$data   = json_decode(file_get_contents('php://input'), true);
$action = $data['action'] ?? '';

// ─── ADD ITEM (Register NFC Tag) ──────────────────────────────────────────────
if ($method === 'POST' && $action === 'add_item') {
    $user_id    = (int)($data['user_id']    ?? 0);
    $item_name  = trim($data['item_name']   ?? '');
    $nfc_tag_id = trim($data['nfc_tag_id']  ?? '');
    $subject    = trim($data['subject']     ?? '');

    if (!$user_id || empty($item_name) || empty($nfc_tag_id)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'User ID, item name, and NFC tag ID required']);
        exit;
    }

    try {
        $pdo = getDBConnection();

        // Check if tag already registered
        $stmt = $pdo->prepare("SELECT item_id FROM items WHERE nfc_tag_id = ?");
        $stmt->execute([$nfc_tag_id]);
        if ($stmt->fetch()) {
            http_response_code(409);
            echo json_encode(['success' => false, 'message' => 'NFC tag already registered']);
            exit;
        }

        $stmt = $pdo->prepare("INSERT INTO items (user_id, item_name, nfc_tag_id, subject) VALUES (?, ?, ?, ?)");
        $stmt->execute([$user_id, $item_name, $nfc_tag_id, $subject]);
        $item_id = (int)$pdo->lastInsertId();

        echo json_encode([
            'success'    => true,
            'message'    => 'Item registered successfully',
            'item_id'    => $item_id,
            'nfc_tag_id' => $nfc_tag_id
        ]);
    } catch (Exception $e) {
        error_log("Add item error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error adding item']);
    }
    exit;
}

// ─── SCAN NFC TAG ─────────────────────────────────────────────────────────────
if ($method === 'POST' && $action === 'scan') {
    $user_id    = (int)($data['user_id']   ?? 0);
    $nfc_tag_id = trim($data['nfc_tag_id'] ?? '');

    if (!$user_id || empty($nfc_tag_id)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'User ID and NFC tag ID required']);
        exit;
    }

    try {
        $pdo = getDBConnection();

        // Find item by NFC tag
        $stmt = $pdo->prepare("SELECT item_id, item_name, subject FROM items WHERE nfc_tag_id = ? AND user_id = ?");
        $stmt->execute([$nfc_tag_id, $user_id]);
        $item = $stmt->fetch();

        if (!$item) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'NFC tag not found']);
            exit;
        }

        $item_id   = $item['item_id'];
        $scan_time = date('Y-m-d H:i:s');

        // Create scan log
        $stmt = $pdo->prepare("INSERT INTO scan_logs (user_id, scan_time) VALUES (?, ?)");
        $stmt->execute([$user_id, $scan_time]);
        $scan_id = (int)$pdo->lastInsertId();

        // Link scanned item to scan log
        $stmt = $pdo->prepare("INSERT INTO scan_items (scan_id, item_id) VALUES (?, ?)");
        $stmt->execute([$scan_id, $item_id]);

        echo json_encode([
            'success'   => true,
            'message'   => 'Scan recorded',
            'scan_id'   => $scan_id,
            'item_id'   => (int)$item_id,
            'item_name' => $item['item_name'],
            'subject'   => $item['subject'],
            'scan_time' => $scan_time
        ]);
    } catch (Exception $e) {
        error_log("Scan error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error recording scan']);
    }
    exit;
}

// ─── GET ITEMS ────────────────────────────────────────────────────────────────
if ($method === 'GET' && !isset($_GET['history'])) {
    $user_id = isset($_GET['user_id']) ? (int)$_GET['user_id'] : null;
    if (!$user_id) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'User ID required']);
        exit;
    }

    try {
        $pdo  = getDBConnection();
        $stmt = $pdo->prepare("SELECT item_id, item_name, nfc_tag_id, subject FROM items WHERE user_id = ? ORDER BY item_name");
        $stmt->execute([$user_id]);
        $items = [];
        while ($row = $stmt->fetch()) {
            $items[] = [
                'item_id'    => (int)$row['item_id'],
                'item_name'  => $row['item_name'],
                'nfc_tag_id' => $row['nfc_tag_id'],
                'subject'    => $row['subject']
            ];
        }
        echo json_encode(['success' => true, 'items' => $items, 'total' => count($items)]);
    } catch (Exception $e) {
        error_log("Get items error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error fetching items']);
    }
    exit;
}

// ─── GET SCAN HISTORY ─────────────────────────────────────────────────────────
if ($method === 'GET' && isset($_GET['history'])) {
    $user_id = isset($_GET['user_id']) ? (int)$_GET['user_id'] : null;
    if (!$user_id) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'User ID required']);
        exit;
    }

    try {
        $pdo  = getDBConnection();
        $stmt = $pdo->prepare("
            SELECT sl.scan_id, sl.scan_time, i.item_name, i.subject
            FROM scan_logs sl
            LEFT JOIN scan_items si ON sl.scan_id = si.scan_id
            LEFT JOIN items i       ON si.item_id = i.item_id
            WHERE sl.user_id = ?
            ORDER BY sl.scan_time DESC
            LIMIT 100
        ");
        $stmt->execute([$user_id]);
        $scans = [];
        while ($row = $stmt->fetch()) {
            $scans[] = [
                'scan_id'   => (int)$row['scan_id'],
                'scan_time' => $row['scan_time'],
                'item_name' => $row['item_name'],
                'subject'   => $row['subject']
            ];
        }
        echo json_encode(['success' => true, 'scans' => $scans, 'total' => count($scans)]);
    } catch (Exception $e) {
        error_log("Get scan history error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error fetching scan history']);
    }
    exit;
}

http_response_code(405);
echo json_encode(['success' => false, 'message' => 'Method not allowed']);
?>
