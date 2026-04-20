<?php
header('Content-Type: application/json');

$host = "localhost";
$port = "3306";
$dbname = "insumosJyK";
$user = "root";
$password = "";

// Conexión a la base de datos
$conn = new mysqli($host, $user, $password, $dbname, $port);

if ($conn->connect_error) {
    die(json_encode(["error" => "Connection failed: " . $conn->connect_error]));
}

$search = isset($_GET['q']) ? $_GET['q'] : '';
$search = strtolower($search);

// Consultar los productos
$sql = $conn->prepare("SELECT id_cliente, nombre, direccion FROM clientes WHERE LOWER(nombre) LIKE ? LIMIT 10");
$likeSearch = "%$search%";
$sql->bind_param("s", $likeSearch);
$sql->execute();

$result = $sql->get_result();
$data = [];

// Formatear resultados
while ($row = $result->fetch_assoc()) {
    $data[] = [
        "id_cliente" => (int)$row['id_cliente'],
        "nombre" => $row['nombre'],
        "direccion" => $row['direccion']
    ];
}

echo json_encode($data);

$conn->close();
?>
