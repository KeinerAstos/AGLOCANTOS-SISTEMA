 <?php
// Datos de conexión a la base de datos MySQL
$host = "localhost"; // Dirección del servidor
$port = "3306"; // Puerto de MySQL (cambia si es necesario)
$dbname = "insumosJyK";
$user = "root"; // Cambia si es necesario
$password = ""; // Cambia si es necesario

// Crear conexión
$conexion = new mysqli($host, $user, $password, $dbname, $port);

if ($conexion->connect_error) {
    die("Error de conexión: " . $conexion->connect_error);
} else {
    echo "Conexión exitosa"; // Temporal para probar
}

// Verificar el parámetro query
if (!isset($_GET['query'])) {
    die("El parámetro 'query' no fue recibido.");
}

$query = $_GET['query'];
echo "Query recibido: $query"; // Temporal para depurar

// Consulta para buscar productos
$sql = "SELECT nombre FROM inventario WHERE nombre LIKE ?";
$stmt = $conexion->prepare($sql);
$query_param = "%" . $query . "%";
$stmt->bind_param("s", $query_param); // El parámetro es de tipo string ('s')
$stmt->execute();
$result = $stmt->get_result();

// Verificar si la consulta ha devuelto resultados
if ($result->num_rows == 0) {
    die("No se encontraron resultados.");
}

// Convertir los resultados a un arreglo
$sugerencias = [];
while ($fila = $result->fetch_assoc()) {
    $sugerencias[] = $fila;
}

// Devolver los resultados como JSON
header('Content-Type: application/json');
echo json_encode($sugerencias);

// Liberar recursos y cerrar conexión
$stmt->free_result();
$stmt->close();
$conexion->close();
?>
