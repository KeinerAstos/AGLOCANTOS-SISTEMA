<?php
include 'conexion.php';

$sql = "SELECT SUM(precio_venta * cantidad) AS total FROM facturas_f";
$result = $conexion->query($sql);

$datos = [];

if ($result && $row = $result->fetch_assoc()) {
    $datos[] = $row;
}

// Cerrar conexión
$conexion->close();

// Convertir a JSON para enviar al frontend
echo json_encode($datos);
?>
