
<?php
include 'conexion.php';

$id_producto = $_GET['id_producto'];

// Eliminamos el filtro de "cantidad_actual > 0" para que veas tus lotes negativos
$sql = "SELECT id_lote, precio_compra, cantidad_actual, fecha_ingreso 
        FROM lotes 
        WHERE id_producto = ? 
        ORDER BY fecha_ingreso DESC";

$stmt = $conexion->prepare($sql);
$stmt->bind_param("i", $id_producto);
$stmt->execute();
$resultado = $stmt->get_result();

$lotes = [];
while ($fila = $resultado->fetch_assoc()) {
    $lotes[] = $fila;
}

echo json_encode($lotes);
$conexion->close();
?>