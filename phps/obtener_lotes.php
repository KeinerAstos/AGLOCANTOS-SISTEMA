<?php
header('Content-Type: application/json');
include 'conexion.php';

$db = isset($conexion) ? $conexion : $conn;
$id_producto = isset($_GET['id_producto']) ? intval($_GET['id_producto']) : 0;

if ($id_producto > 0) {
    $sql = $db->prepare("SELECT id_lote, cantidad_actual, precio_compra 
                         FROM lotes 
                         WHERE id_producto = ? AND cantidad_actual 
                         ORDER BY id_lote DESC");
    $sql->bind_param("i", $id_producto);
    $sql->execute();
    $result = $sql->get_result();
    
    $lotes = [];
    while ($row = $result->fetch_assoc()) {
        $lotes[] = $row;
    }
    echo json_encode($lotes);
} else {
    echo json_encode([]);
}
$db->close();
?>