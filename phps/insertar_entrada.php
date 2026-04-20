<?php
include 'conexion.php';

// 1. Recibir datos del formulario
// Asegúrate de que en el HTML agregaste el campo 'precio_compra_lote'
$id_compra        = $_POST['id_compra'];
$id_producto      = $_POST['id_producto'];
$cantidad_entrada = $_POST['cantidad_entrada'];
$fecha_compra     = $_POST['fecha_compra'];
$precio_unitario  = $_POST['precio_compra_lote']; // El precio al que compraste hoy

// 2. Insertar en la tabla 'entrada' (Historial de facturas de compra)
$sql_entrada = "INSERT INTO entrada (id_compra, id_producto, cantidad, fecha_compra) 
                VALUES ('$id_compra', '$id_producto', '$cantidad_entrada', '$fecha_compra')";

if (mysqli_query($conexion, $sql_entrada)) {
    
    // 3. CREAR EL LOTE (Esto es lo que el buscador de ventas leerá)
    // cantidad_inicial y cantidad_actual empiezan siendo iguales
    $sql_lote = "INSERT INTO lotes (id_producto, id_compra, cantidad_inicial, cantidad_actual, precio_compra, fecha_entrada) 
                 VALUES ('$id_producto', '$id_compra', '$cantidad_entrada', '$cantidad_entrada', '$precio_unitario', '$fecha_compra')";
    
    if (mysqli_query($conexion, $sql_lote)) {
        // Redireccionar de vuelta al inventario con éxito
        header("Location: ../inventario.html?status=success");
    } else {
        echo "Error al crear el lote: " . mysqli_error($conexion);
    }
    
} else {
    echo "Error al registrar la entrada: " . mysqli_error($conexion);
}

mysqli_close($conexion);
?>