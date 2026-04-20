<?php
include 'conexion.php';
$sql = " SELECT i.id_producto,
    i.nombre,
    sum(e.cantidad) AS sum,
    i.precio_compra
   FROM inventario i,
    entrada e
  WHERE i.id_producto = e.id_producto
  GROUP BY i.id_producto;";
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