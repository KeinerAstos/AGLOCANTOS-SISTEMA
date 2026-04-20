<?php
include 'conexion.php';

$id_prod = $_POST['id_producto'];
$id_lote = $_POST['id_lote'];
$cantidad = $_POST['cantidad_venta'];
$precio_v = $_POST['precio_venta'];
$fecha = $_POST['fecha_venta'];

// 1. Insertar en tabla ventas
$sql1 = "INSERT INTO ventas (id_producto, id_lote, cantidad_venta, precio_venta, fecha_venta) VALUES (?, ?, ?, ?, ?)";
$stmt1 = $conexion->prepare($sql1);
$stmt1->bind_param("iidds", $id_prod, $id_lote, $cantidad, $precio_v, $fecha);
$stmt1->execute();

// 2. Descontar stock del lote elegido
$sql2 = "UPDATE lotes SET cantidad_actual = cantidad_actual - ? WHERE id_lote = ?";
$stmt2 = $conexion->prepare($sql2);
$stmt2->bind_param("di", $cantidad, $id_lote);
$stmt2->execute();

$conexion->close();
header("Location: ../ventas_diarias.html?success=1");
?>