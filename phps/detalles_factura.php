<?php
include 'conexion.php';

// Obtener el id_cliente desde la solicitud GET
$id_cliente = isset($_GET['id_cliente']) ? intval($_GET['id_cliente']) : 0;

if ($id_cliente > 0) {
    $sql = "SELECT 
                id_factura, 
                SUM(precio_venta*cantidad) AS total, 
                fecha_venta 
            FROM facturas_f 
            WHERE id_cliente = ? 
            GROUP BY id_factura, fecha_venta";

    // Preparar la consulta para prevenir inyecciones SQL
    $stmt = $conexion->prepare($sql);
    $stmt->bind_param("i", $id_cliente);
    $stmt->execute();
    $result = $stmt->get_result();

    $datos = [];
    if ($result->num_rows > 0) {
        while ($row = $result->fetch_assoc()) {
            $datos[] = $row;
        }
    }

    // Cerrar la declaración
    $stmt->close();
} else {
    $datos = ["error" => "ID de cliente inválido"];
}

// Cerrar conexión
$conexion->close();

// Convertir a JSON para enviar al frontend
echo json_encode($datos);
?>
