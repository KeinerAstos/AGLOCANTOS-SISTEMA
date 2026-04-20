<?php
include 'conexion.php';

// Solo recibimos el nombre y el stock inicial
$nombre = $_POST['nombre_producto'];
$stock_inicial = $_POST['stock_inicial'] ?? 0;
$precio_compra_inicial = $_POST['precio_compra_inicial'] ?? 0;

// 1. Insertar solo el nombre en la tabla inventario
$sql_prod = "INSERT INTO inventario (nombre) VALUES (?)";
$stmt_prod = $conexion->prepare($sql_prod);
$stmt_prod->bind_param("s", $nombre);

if ($stmt_prod->execute()) {
    $id_producto_nuevo = $conexion->insert_id; // ID generado automáticamente

    // 2. Crear el lote inicial para que aparezca en tus tarjetas de diseño
    // Usamos la tabla 'lotes' que sí tiene precio y cantidades
    $fecha_hoy = date('Y-m-d');
    $sql_lote = "INSERT INTO lotes (id_producto, cantidad_inicial, cantidad_actual, precio_compra, fecha_ingreso) 
                 VALUES (?, ?, ?, ?, ?)";
    $stmt_lote = $conexion->prepare($sql_lote);
    $stmt_lote->bind_param("iddds", $id_producto_nuevo, $stock_inicial, $stock_inicial, $precio_compra_inicial, $fecha_hoy);
    $stmt_lote->execute();

    header("Location: ../inventario.html?status=success");
} else {
    echo "Error: " . $conexion->error;
}

$conexion->close();
?>