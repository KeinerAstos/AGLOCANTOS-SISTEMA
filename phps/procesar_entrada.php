<?php
include 'conexion.php';

// Recibir datos
$id_lote_manual = $_POST['id_lote_seleccionado']; // ID del botón presionado (opcional)
$id_producto     = $_POST['id_producto'];
$id_compra       = $_POST['id_compra'];
$cantidad        = $_POST['cantidad_entrada'];
$precio_hoy      = $_POST['precio_compra_lote'];
$fecha           = $_POST['fecha_compra'];

if (!empty($id_lote_manual)) {
    // ESCENARIO 1: Seleccionaste un lote específico en la interfaz
    $sql = "UPDATE lotes 
            SET cantidad_actual = cantidad_actual + ?, 
                cantidad_inicial = cantidad_inicial + ? 
            WHERE id_lote = ?";
    $stmt = $conexion->prepare($sql);
    $stmt->bind_param("ddi", $cantidad, $cantidad, $id_lote_manual);
} else {
    // ESCENARIO 2: No seleccionaste lote. Verificamos si existe uno con el mismo precio
    $check = "SELECT id_lote FROM lotes WHERE id_producto = ? AND precio_compra = ? AND cantidad_actual >= 0 LIMIT 1";
    $stmt_c = $conexion->prepare($check);
    $stmt_c->bind_param("id", $id_producto, $precio_hoy);
    $stmt_c->execute();
    $res = $stmt_c->get_result();

    if ($row = $res->fetch_assoc()) {
        // El precio coincide con uno existente, lo acumulamos ahí
        $id_auto = $row['id_lote'];
        $sql = "UPDATE lotes SET cantidad_actual = cantidad_actual + ?, cantidad_inicial = cantidad_inicial + ? WHERE id_lote = ?";
        $stmt = $conexion->prepare($sql);
        $stmt->bind_param("ddi", $cantidad, $cantidad, $id_auto);
    } else {
        // ESCENARIO 3: Es un precio nuevo o no hay lotes, creamos uno nuevo
        $sql = "INSERT INTO lotes (id_producto, id_compra, cantidad_inicial, cantidad_actual, precio_compra, fecha_ingreso) 
                VALUES (?, ?, ?, ?, ?, ?)";
        $stmt = $conexion->prepare($sql);
        $stmt->bind_param("iiddss", $id_producto, $id_compra, $cantidad, $cantidad, $precio_hoy, $fecha);
    }
}

if ($stmt->execute()) {
    // Registrar en el historial de entradas general
    $sql_hist = "INSERT INTO entrada (id_compra, id_producto, cantidad, fecha_compra) VALUES (?, ?, ?, ?)";
    $stmt_h = $conexion->prepare($sql_hist);
    $stmt_h->bind_param("iids", $id_compra, $id_producto, $cantidad, $fecha);
    $stmt_h->execute();

    header("Location: ../inventario.html?msg=success");
} else {
    echo "Error: " . $conexion->error;
}

$conexion->close();
?>