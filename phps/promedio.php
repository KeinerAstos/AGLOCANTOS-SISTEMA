<?php
include 'conexion.php';

// Recibir las fechas del formulario
$fecha_inicio = $_POST['fecha_inicio'];
$fecha_final = $_POST['fecha_final'];

$sql = "
SELECT 
    *
FROM 
    ventas AS v
    LEFT JOIN 
             (SELECT id_producto, nombre
              FROM inventario
              GROUP BY id_producto) AS inventario
         ON 
             v.id_producto = inventario.id_producto
WHERE 
    fecha_venta BETWEEN ? AND ?";

// Preparar la consulta
$stmt = $conexion->prepare($sql);
$stmt->bind_param('ss', $fecha_inicio, $fecha_final);
$stmt->execute();
$result = $stmt->get_result();

$datos = [];
if ($result->num_rows > 0) {
    while ($row = $result->fetch_assoc()) {
        $datos[] = $row;
    }
}

// Cerrar la conexión
$stmt->close();
$conexion->close();

// Convertir a JSON para enviar al frontend
echo json_encode($datos);
?>
