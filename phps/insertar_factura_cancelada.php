<?php
include 'conexion.php';

// Configurar cabecera para respuesta JSON
header('Content-Type: application/json');

// Datos generales de la factura
$id_factura = $_POST['id_factura'];
$fecha_cancelacion = $_POST['fecha_cancelacion']; // Recibimos la nueva fecha del form
$id_cliente = $_POST['id_cliente'];

// Datos de los productos (Arrays)
$id_productos = $_POST['id_producto'];
$id_lotes = $_POST['id_lote']; // Nuevo campo
$cantidades = $_POST['cantidad'];
$precios = $_POST['precio_venta'];

// Inicia una transacción para garantizar consistencia
mysqli_begin_transaction($conexion);

try {
    // Validar que existan productos
    if (empty($id_productos)) {
        throw new Exception("No hay productos seleccionados.");
    }

    // Preparar la sentencia una sola vez (más eficiente)
    // Ajustado para incluir id_lote y usar fecha_cancelacion
    $sql = "INSERT INTO facturas_c (id_factura, id_producto, id_lote, cantidad, precio_venta, fecha_venta, id_cliente, fecha_cancelacion)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)";
    
    $stmt = mysqli_prepare($conexion, $sql);
    
    if (!$stmt) {
        throw new Exception("Error en la preparación: " . mysqli_error($conexion));
    }

    // Inserta cada producto en el bucle
    for ($i = 0; $i < count($id_productos); $i++) {
        $id_prod = $id_productos[$i];
        $id_lote = $id_lotes[$i]; // Obtener el lote correspondiente
        $cant = (float)$cantidades[$i];
        $prec = (float)$precios[$i];
        
        // Usamos la misma fecha_cancelacion para ambos campos de fecha en este contexto
        // Tipos: i (int), i (int), i (int), d (double), d (double), s (string), i (int), s (string)
        mysqli_stmt_bind_param($stmt, 'iiiddsis', 
            $id_factura, 
            $id_prod, 
            $id_lote, 
            $cant, 
            $prec, 
            $fecha_cancelacion, 
            $id_cliente, 
            $fecha_cancelacion
        );

        if (!mysqli_stmt_execute($stmt)) {
            throw new Exception("Error en ejecución en la fila $i: " . mysqli_stmt_error($stmt));
        }
    }

    mysqli_stmt_close($stmt);

    // Confirma la transacción
    mysqli_commit($conexion);
    
    echo json_encode([
        "ok" => true,
        "id_factura" => $id_factura
    ]);

} catch (Exception $e) {
    // Revertir transacción en caso de error
    mysqli_rollback($conexion);
    echo json_encode([
        "ok" => false,
        "error" => $e->getMessage()
    ]);
}

mysqli_close($conexion);
?>