<?php
// Desactivar visualización de errores HTML para no romper el JSON
ini_set('display_errors', 0);
header('Content-Type: application/json');

$host = "localhost";
$dbname = "insumosJyK";
$user = "root";
$password = "";

$conn = new mysqli($host, $user, $password, $dbname);

if ($conn->connect_error) {
    echo json_encode(["error" => "Error de conexión"]);
    exit;
}

$search = isset($_GET['q']) ? $_GET['q'] : '';
$likeSearch = "%" . $conn->real_escape_string($search) . "%";

// Consulta ajustada a tus capturas: id_lote, id_producto, precio_compra, cantidad_actual
$sql = "SELECT l.id_lote, l.id_producto, i.nombre, l.precio_compra, l.cantidad_actual 
        FROM lotes l 
        INNER JOIN inventario i ON l.id_producto = i.id_producto 
        WHERE i.nombre LIKE ? 
        LIMIT 10";

$stmt = $conn->prepare($sql);
$stmt->bind_param("s", $likeSearch);
$stmt->execute();
$result = $stmt->get_result();

$data = [];
while ($row = $result->fetch_assoc()) {
    $data[] = [
        "id_lote" => (int)$row['id_lote'],
        "id_producto" => (int)$row['id_producto'],
        "nombre" => $row['nombre'],
        "precio_compra" => (float)$row['precio_compra'],
        "stock" => (float)$row['cantidad_actual'] // Usamos cantidad_actual de tu tabla
    ];
}

echo json_encode($data);
$conn->close();