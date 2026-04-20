<?php
include 'conexion.php';
header('Content-Type: application/json');

// Esta consulta suma todos los lotes, permitiendo resultados negativos o cero.
$sql = "SELECT 
            i.id_producto,
            i.nombre,
            (SELECT COALESCE(SUM(l.cantidad_actual), 0) 
             FROM lotes l 
             WHERE l.id_producto = i.id_producto) AS stock_total,
            (SELECT l2.precio_compra 
             FROM lotes l2 
             WHERE l2.id_producto = i.id_producto 
             ORDER BY l2.id_lote DESC LIMIT 1) AS ultimo_precio
        FROM inventario i
        ORDER BY i.nombre ASC";

$result = $conexion->query($sql);
$datos = [];

if ($result) {
    while ($row = $result->fetch_assoc()) {
        $datos[] = [
            "id_producto" => (int)$row['id_producto'],
            "nombre" => $row['nombre'],
            "stock_total" => (float)$row['stock_total'],
            "precio_compra" => $row['ultimo_precio'] ? (float)$row['ultimo_precio'] : 0.0
        ];
    }
}

echo json_encode($datos);
$conexion->close();
?>