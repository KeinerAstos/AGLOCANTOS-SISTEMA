	<?php 
	include 'conexion.php';

	$nombre = $_POST['nombre_cliente'];
	$direccion = $_POST['direccion'];
	$telefono = $_POST['telefono'];

	$sql = "insert INTO clientes (nombre,direccion,telefono) values ('".$nombre."','".$direccion."','".$telefono."');";
	mysqli_query($conexion,$sql) or die (mysqli_error());
	mysqli_close($conexion);

	?>