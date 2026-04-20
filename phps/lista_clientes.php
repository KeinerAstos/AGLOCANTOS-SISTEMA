<?php
include 'conexion.php';
$sql = " SELECT * from clientes";
$result = $conexion->query($sql);

$datos = [];
if ($result->num_rows > 0) {
    while($row = $result->fetch_assoc()) {
        $datos[] = $row;
    }
}

// Cerrar conexión
$conexion->close();

// Convertir a JSON para enviar al frontend
echo json_encode($datos);
?>