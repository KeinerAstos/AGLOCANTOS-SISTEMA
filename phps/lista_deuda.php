<?php
include 'conexion.php';

$sql = "
SELECT cli.id_cliente as id_cliente, cli.nombre as nombre ,sum(precio_venta*cantidad) as precio_venta 
from clientes as cli, facturas_f as fac 
where cli.id_cliente = fac.id_cliente 
group by (cli.id_cliente)";
$result = $conexion->query($sql);

$datos = [];
if ($result->num_rows > 0) {
    while($row = $result->fetch_assoc()) {
        $datos[] = $row;
    }
}

// Cerrar conexión
$conexion->close();

// Convertir a JSON para enviar al frontend
echo json_encode($datos);
?>