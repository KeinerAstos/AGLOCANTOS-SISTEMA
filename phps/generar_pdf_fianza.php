<?php
require('fpdf/fpdf.php'); // Ajusta la ruta según tu estructura
include 'conexion.php';

// Validar que el ID llegue correctamente
if (!isset($_GET['id'])) {
    die("ID de factura no proporcionado.");
}

$id_factura = $_GET['id'];

/* ===== DATOS FACTURA FIANZA ===== */
// Buscamos en facturas_f y unimos con clientes
$sql = "
SELECT ff.id_factura, ff.fecha_venta, c.id_cliente, c.nombre, c.direccion, c.telefono
FROM facturas_f ff
JOIN clientes c ON c.id_cliente = ff.id_cliente
WHERE ff.id_factura = ?
LIMIT 1
";
$stmt = $conexion->prepare($sql);
$stmt->bind_param("i", $id_factura);
$stmt->execute();
$factura = $stmt->get_result()->fetch_assoc();

if (!$factura) {
    die("Factura no encontrada.");
}

/* ===== PRODUCTOS DE LA FIANZA ===== */
// Unimos con inventario para traer el nombre del producto
$sql = "
SELECT i.nombre, ff.cantidad, ff.precio_venta
FROM facturas_f ff
JOIN inventario i ON i.id_producto = ff.id_producto
WHERE ff.id_factura = ?
";
$stmt = $conexion->prepare($sql);
$stmt->bind_param("i", $id_factura);
$stmt->execute();
$productos = $stmt->get_result();

/* ===== GENERACIÓN DEL PDF ===== */
$pdf = new FPDF('P','mm','A4');
$pdf->AddPage();

/* ========= ENCABEZADO (Mismo diseño solicitado) ========= */
// Nota: Verifica que la ruta de la imagen sea correcta
if (file_exists('../imagenes/logo.png')) {
    $pdf->Image('../imagenes/logo.png',10,10,38);
}

$pdf->SetFont('Arial','B',13);
$pdf->SetXY(50,10);
$pdf->Cell(90,6,'AGLO CANTOS');

$pdf->SetFont('Arial','',9);
$pdf->SetXY(50,16);
$pdf->Cell(90,5,utf8_decode('Dirección: Calle 51 Sur #16A - 37'));
$pdf->SetXY(50,21);
$pdf->Cell(90,5,utf8_decode('Teléfono: 311 492 8797'));

/* ========= BLOQUE FACTURA (Título FIANZA) ========= */
$pdf->SetXY(140,10);
$pdf->SetFont('Arial','B',10);
$pdf->Cell(60,7,'COMPROBANTE FIANZA',1,2,'C');

$pdf->SetFont('Arial','',9);
$pdf->Cell(60,6,'No. '.$factura['id_factura'],1,2,'C');
$pdf->Cell(60,6,'Fecha: '.$factura['fecha_venta'],1,2,'C');

$pdf->Ln(6);

/* ========= CLIENTE ========= */
$pdf->SetFont('Arial','B',10);
$pdf->Cell(0,6,'DATOS DEL CLIENTE',0,1);

$pdf->SetFont('Arial','',9);
$pdf->Cell(25,6,'Nombre:');
$pdf->Cell(90,6,utf8_decode($factura['nombre']),0,1);

$pdf->Cell(25,6,utf8_decode('Dirección:'));
$pdf->Cell(120,6,utf8_decode($factura['direccion']),0,1);

$pdf->Cell(25,6,utf8_decode('Teléfono:'));
$pdf->Cell(60,6,$factura['telefono'],0,1);

$pdf->Ln(4);

/* ========= TABLA DE PRODUCTOS ========= */
$startY = $pdf->GetY();
$pdf->Line(10, $startY, 200, $startY);

/* ENCABEZADOS DE TABLA */
$pdf->SetFont('Arial','B',9);
$pdf->Cell(90,7,utf8_decode('Descripción'),0,0,'L');
$pdf->Cell(20,7,'Cant.',0,0,'C');
$pdf->Cell(35,7,'V. Unitario',0,0,'C');
$pdf->Cell(45,7,'Total',0,1,'C');

$pdf->Line(10, $pdf->GetY(), 200, $pdf->GetY());

/* CUERPO DE LA TABLA */
$pdf->SetFont('Arial','',9);
$subtotal = 0;

while ($row = $productos->fetch_assoc()) {
    $total_linea = $row['cantidad'] * $row['precio_venta'];
    $subtotal += $total_linea;

    $pdf->Cell(90,7,utf8_decode($row['nombre']),0,0,'L');
    $pdf->Cell(20,7,$row['cantidad'],0,0,'C');
    $pdf->Cell(35,7,number_format($row['precio_venta'],0,',','.'),0,0,'R');
    $pdf->Cell(45,7,number_format($total_linea,0,',','.'),0,1,'R');
}

/* Línea final y columnas verticales */
$tabla_fin = $pdf->GetY();
$pdf->Line(10, $tabla_fin, 200, $tabla_fin); // Línea inferior

// Dibujar líneas verticales para cerrar la cuadrícula
$pdf->Line(10,  $startY, 10,  $tabla_fin);  // Izquierda
$pdf->Line(100, $startY, 100, $tabla_fin); // Entre descripción y cant
$pdf->Line(120, $startY, 120, $tabla_fin); // Entre cant y unitario
$pdf->Line(155, $startY, 155, $tabla_fin); // Entre unitario y total
$pdf->Line(200, $startY, 200, $tabla_fin); // Derecha

/* ========= BLOQUE TOTAL ========= */
$pdf->Ln(4);
$pdf->SetFont('Arial','B',11);
$pdf->Cell(145,8,'TOTAL FIANZA:',0,0,'R');
$pdf->Cell(45,8,number_format($subtotal,0,',','.'),1,1,'R');

/* ========= FIRMAS ========= */
$pdf->Ln(12);
$pdf->SetFont('Arial','',9);
$pdf->Cell(95,6,'Firma Cliente: ___________________________',0,0);
$pdf->Cell(0,6,'Firma Vendedor: ___________________________',0,1);

/* ========= PIE DE PAGINA ========= */
$pdf->Ln(6);
$pdf->SetFont('Arial','',8);
$pdf->MultiCell(0,4,
utf8_decode(
"Comprobante de fianza generado por sistema.\n".
"Esta mercancía se entrega bajo condición de crédito.\n".
"No responsable de IVA."
)
);

$pdf->Output();
?>