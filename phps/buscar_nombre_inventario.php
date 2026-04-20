<?php
// 1. Forzar que cualquier error se envíe como JSON y no como HTML
error_reporting(0);
header('Content-Type: application/json');

$host = "localhost";
$port = "3306";
$dbname = "insumosJyK";
$user = "root";
$password = "";

$conn = new mysqli($host, $user, $password, $dbname, $port);

if ($conn->connect_error) {
    echo json_encode(["error" => "Error de conexión: " . $conn->connect_error]);
    exit;
}

$search = isset($_GET['q']) ? trim($_GET['q']) : '';

if (empty($search)) {
    echo json_encode([]);
    $conn->close();
    exit;
}

$likeSearch = "%" . $conn->real_escape_string($search) . "%";

// Esta consulta es más robusta: trae el nombre y el precio del LOTE más reciente
$query = "SELECT i.id_producto, i.nombre, 
          (SELECT l.precio_compra FROM lotes l WHERE l.id_producto = i.id_producto ORDER BY l.id_lote DESC LIMIT 1) as precio_sugerido
          FROM inventario i 
          WHERE i.nombre LIKE ? 
          LIMIT 10";

$sql = $conn->prepare($query);
$sql->bind_param("s", $likeSearch);
$sql->execute();
$result = $sql->get_result();

$data = [];
while ($row = $result->fetch_assoc()) {
    $data[] = [
        "id_producto" => (int)$row['id_producto'],
        "nombre" => $row['nombre'],
        "precio_compra" => $row['precio_sugerido'] ? (float)$row['precio_sugerido'] : 0
    ];
}

echo json_encode($data);

$sql->close();
$conn->close();
?>