<?php
include 'conexion.php';

// Actualizamos el SQL para usar la relación con la tabla LOTES
$sql = "SELECT 
            V.id_venta AS id_venta,
            V.id_producto AS id_producto, 
            I.nombre AS nombre, 
            V.cantidad_venta AS cantidad_venta, 
            L.precio_compra AS precio_compra, -- Ahora viene de la tabla lotes
            V.precio_venta AS precio_venta,
            (V.cantidad_venta * L.precio_compra) AS total_compra, -- Cálculo real basado en el lote
            (V.cantidad_venta * V.precio_venta) AS total_venta, 
            V.fecha_venta AS fecha_venta
        FROM ventas V
        JOIN lotes L ON V.id_lote = L.id_lote -- Vinculamos por el ID de Lote
        JOIN inventario I ON I.id_producto = V.id_producto -- Solo para traer el nombre
        ORDER BY V.fecha_venta DESC, V.id_venta DESC";

$result = $conexion->query($sql);

$datos = [];
if ($result && $result->num_rows > 0) {
    while($row = $result->fetch_assoc()) {
        $datos[] = $row;
    }
} else if (!$result) {
    // Por si hay algún error en la consulta mientras pruebas
    die(json_encode(["error" => $conexion->error]));
}

// Cerrar conexión
$conexion->close();

// Convertir a JSON para enviar al frontend
echo json_encode($datos);
?>