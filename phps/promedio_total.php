<?php
include 'conexion.php';

header('Content-Type: application/json');

try {
    if ($conexion->connect_error) {
        throw new Exception('Error en la conexión: ' . $conexion->connect_error);
    }

    $sql = "
    SELECT 
        mes_base,
        CONCAT(
            '21 ',
            DATE_FORMAT(mes_base, '%b %Y'),
            ' - 20 ',
            DATE_FORMAT(DATE_ADD(mes_base, INTERVAL 1 MONTH), '%b %Y')
        ) AS rango,
        SUM(precio_total) AS precio_total,
        SUM(compra_total) AS compra_total,
        SUM(ganancia) AS ganancia
    FROM (
        -- VENTAS DIRECTAS (Usando id_lote para el costo real)
        SELECT 
            DATE_FORMAT(
                CASE 
                    WHEN DAY(vt.fecha_venta) >= 21 
                        THEN DATE_FORMAT(vt.fecha_venta, '%Y-%m-01')
                    ELSE DATE_FORMAT(DATE_SUB(vt.fecha_venta, INTERVAL 1 MONTH), '%Y-%m-01')
                END,
            '%Y-%m-01') AS mes_base,
            SUM(vt.precio_venta * vt.cantidad_venta) AS precio_total,
            SUM(L.precio_compra * vt.cantidad_venta) AS compra_total,
            SUM((vt.precio_venta * vt.cantidad_venta) - (L.precio_compra * vt.cantidad_venta)) AS ganancia
        FROM ventas vt
        INNER JOIN lotes L ON vt.id_lote = L.id_lote
        WHERE vt.fecha_venta IS NOT NULL
        GROUP BY mes_base

        UNION ALL

        -- FACTURAS CANCELADAS (Asegúrate de que facturas_c también tenga id_lote)
        SELECT 
            DATE_FORMAT(
                CASE 
                    WHEN DAY(fc.fecha_cancelacion) >= 21 
                        THEN DATE_FORMAT(fc.fecha_cancelacion, '%Y-%m-01')
                    ELSE DATE_FORMAT(DATE_SUB(fc.fecha_cancelacion, INTERVAL 1 MONTH), '%Y-%m-01')
                END,
            '%Y-%m-01') AS mes_base,
            SUM(fc.precio_venta * fc.cantidad) AS precio_total,
            SUM(L.precio_compra * fc.cantidad) AS compra_total,
            SUM((fc.precio_venta * fc.cantidad) - (L.precio_compra * fc.cantidad)) AS ganancia
        FROM facturas_c fc
        INNER JOIN lotes L ON fc.id_lote = L.id_lote
        WHERE fc.fecha_cancelacion IS NOT NULL
        GROUP BY mes_base

    ) AS total
    GROUP BY mes_base
    ORDER BY mes_base ASC
    ";

    $resultado = $conexion->query($sql);
    $datos = [];

    if ($resultado) {
        while ($fila = $resultado->fetch_assoc()) {
            $datos[] = $fila;
        }
    }

    echo json_encode($datos);

} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['error' => $e->getMessage()]);
}
?>