<?php
// Desactivar cualquier salida de error HTML para que no rompa el JSON
error_reporting(0);
header('Content-Type: application/json');

include 'conexion.php';

// Verificar que el ID existe
if (!isset($_GET['id'])) {
    echo json_encode(["success" => false, "message" => "ID no proporcionado"]);
    exit;
}

$id_venta = $_GET['id'];

// 1. Obtener info de la venta
$sql_info = "SELECT id_lote, cantidad_venta FROM ventas WHERE id_venta = ?";
$stmt_info = $conexion->prepare($sql_info);
$stmt_info->bind_param("i", $id_venta);
$stmt_info->execute();
$resultado = $stmt_info->get_result();
$venta = $resultado->fetch_assoc();

if ($venta) {
    $id_lote = $venta['id_lote'];
    $cantidad = $venta['cantidad_venta'];

    // Iniciar transacción para seguridad
    $conexion->begin_transaction();

    try {
        // 2. Devolver stock
        $sql_update = "UPDATE lotes SET cantidad_actual = cantidad_actual + ? WHERE id_lote = ?";
        $stmt_update = $conexion->prepare($sql_update);
        $stmt_update->bind_param("di", $cantidad, $id_lote);
        $stmt_update->execute();

        // 3. Eliminar venta
        $sql_delete = "DELETE FROM ventas WHERE id_venta = ?";
        $stmt_delete = $conexion->prepare($sql_delete);
        $stmt_delete->bind_param("i", $id_venta);
        $stmt_delete->execute();

        $conexion->commit();
        echo json_encode(["success" => true]);
    } catch (Exception $e) {
        $conexion->rollback();
        echo json_encode(["success" => false, "message" => "Error en la base de datos"]);
    }
} else {
    echo json_encode(["success" => false, "message" => "Venta no encontrada"]);
}

$conexion->close();
?>