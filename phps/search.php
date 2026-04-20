<?php
// Evitar que cualquier error previo ensucie la salida JSON
error_reporting(0); 
header('Content-Type: application/json');

include 'conexion.php'; 

// IMPORTANTE: Verifica si tu variable en conexion.php es $conexion o $conn
// Si es $conexion, cambia todas las apariciones de $conn por $conexion
$db = isset($conexion) ? $conexion : $conn; 

$search = isset($_GET['q']) ? $_GET['q'] : '';
$search = strtolower($db->real_escape_string($search));

$sql = $db->prepare("
    SELECT 
        l.id_lote, 
        l.id_producto, 
        i.nombre, 
        l.precio_compra, 
        l.cantidad_actual AS stock
    FROM 
        lotes AS l
    JOIN 
        inventario AS i ON l.id_producto = i.id_producto
    WHERE 
        LOWER(i.nombre) LIKE ? OR l.id_producto LIKE ?
    ORDER BY 
        l.cantidad_actual DESC, l.id_lote ASC 
    LIMIT 10
");

$likeSearch = "%$search%";
$sql->bind_param("ss", $likeSearch, $likeSearch);
$sql->execute();
$result = $sql->get_result();
$data = [];

while ($row = $result->fetch_assoc()) {
    $data[] = [
        "id_lote" => (int)$row['id_lote'],
        "id_producto" => (int)$row['id_producto'],
        "nombre" => $row['nombre'],
        "precio_compra" => (float)$row['precio_compra'],
        "stock" => (float)$row['stock']
    ];
}

echo json_encode($data);
$db->close();
?>