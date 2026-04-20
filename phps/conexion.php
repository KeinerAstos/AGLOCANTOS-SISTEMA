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
    
}
?>  