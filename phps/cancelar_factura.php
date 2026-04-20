<?php
include 'conexion.php';     

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // Obtener datos de la solicitud
    $input_data = json_decode(file_get_contents("php://input"), true);
    $id_factura = $input_data['id_factura'] ?? null;
    $fecha_cancelacion = $input_data['fecha_cancelacion'] ?? null;

    // Verificar que los datos necesarios están presentes
    if (!$id_factura || !$fecha_cancelacion) {
        echo json_encode(['success' => false, 'message' => 'Faltan datos requeridos']);
        exit;
    }

    // Iniciar una transacción para asegurar la integridad de los datos
    $conexion->begin_transaction();

    try {
        // Insertar los datos en la tabla facturas_c con la fecha de cancelación
        $sqlInsert = "
        INSERT INTO facturas_c (id_factura, id_producto, cantidad, precio_venta, fecha_venta, id_cliente, fecha_cancelacion)
        SELECT id_factura, id_producto, cantidad, precio_venta, fecha_venta, id_cliente, ?
        FROM facturas_f
        WHERE id_factura = ?;
        ";
        $stmtInsert = $conexion->prepare($sqlInsert);
        $stmtInsert->bind_param('si', $fecha_cancelacion, $id_factura);
        $stmtInsert->execute();
        $stmtInsert->close();

        // Eliminar la factura de la tabla facturas_f
        $sqlDelete = "DELETE FROM facturas_f WHERE id_factura = ?;";
        $stmtDelete = $conexion->prepare($sqlDelete);
        $stmtDelete->bind_param('i', $id_factura);
        $stmtDelete->execute();
        $stmtDelete->close();

        // Confirmar la transacción
        $conexion->commit();

        echo json_encode(['success' => true, 'message' => 'Factura cancelada exitosamente']);
    } catch (Exception $e) {
        // Revertir la transacción en caso de error
        $conexion->rollback();
        echo json_encode(['success' => false, 'message' => 'Error al cancelar la factura: ' . $e->getMessage()]);
    }

    $conexion->close();
}
?>
