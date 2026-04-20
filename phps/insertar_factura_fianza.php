<?php
// Desactivar visualización de errores HTML para no romper el JSON
ini_set('display_errors', 0);
header('Content-Type: application/json');

include 'conexion.php';

$response = ["success" => false, "message" => ""];

try {
    if (!isset($_POST['id_producto'])) throw new Exception("No hay productos en la factura");

    $id_factura   = $_POST['id_factura'];
    $fecha_venta  = $_POST['fecha_venta'];
    $id_cliente   = $_POST['id_cliente'];
    $id_productos = $_POST['id_producto'];
    $cantidades   = $_POST['cantidad'];
    $precios      = $_POST['precio_venta'];
    $lotes        = $_POST['id_lote']; // ¡Importante según tu imagen!

    mysqli_begin_transaction($conexion);

    $sql = "INSERT INTO facturas_f (id_factura, id_producto, cantidad, precio_venta, fecha_venta, id_cliente, id_lote) 
            VALUES (?, ?, ?, ?, ?, ?, ?)";
    $stmt = mysqli_prepare($conexion, $sql);

    for ($i = 0; $i < count($id_productos); $i++) {
        // Vinculamos: id_fac(i), id_prod(i), cant(d), precio(d), fecha(s), id_cli(i), id_lote(i)
        mysqli_stmt_bind_param($stmt, 'iiddssi', 
            $id_factura, 
            $id_productos[$i], 
            $cantidades[$i], 
            $precios[$i], 
            $fecha_venta, 
            $id_cliente, 
            $lotes[$i]
        );

        if (!mysqli_stmt_execute($stmt)) {
            throw new Exception("Error en item " . ($i+1) . ": " . mysqli_stmt_error($stmt));
        }
    }

    mysqli_commit($conexion);
    $response["success"] = true;
    $response["message"] = "Factura #$id_factura guardada con éxito";

} catch (Exception $e) {
    if(isset($conexion)) mysqli_rollback($conexion);
    $response["message"] = $e->getMessage();
}

echo json_encode($response);
mysqli_close($conexion);