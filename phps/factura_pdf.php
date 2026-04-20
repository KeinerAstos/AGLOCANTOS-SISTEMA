<?php
require('fpdf/fpdf.php');
include 'conexion.php';

$id_factura = $_GET['id'];

/* ===== DATOS FACTURA ===== */
$sql = "
SELECT fc.id_factura, fc.fecha_venta, c.id_cliente, c.nombre, c.direccion, c.telefono
FROM facturas_c fc
JOIN clientes c ON c.id_cliente = fc.id_cliente
WHERE fc.id_factura = ?
LIMIT 1
";
$stmt = $conexion->prepare($sql);
$stmt->bind_param("i", $id_factura);
$stmt->execute();
$factura = $stmt->get_result()->fetch_assoc();

/* ===== PRODUCTOS ===== */
$sql = "
SELECT i.nombre, fc.cantidad, fc.precio_venta
FROM facturas_c fc
JOIN inventario i ON i.id_producto = fc.id_producto
WHERE fc.id_factura = ?
";
$stmt = $conexion->prepare($sql);
$stmt->bind_param("i", $id_factura);
$stmt->execute();
$productos = $stmt->get_result();

/* ===== PDF ===== */
$pdf = new FPDF('P','mm','A4');
$pdf->AddPage();

/* ========= ENCABEZADO ========= */
$pdf->Image('../imagenes/logo.png',10,10,38);

$pdf->SetFont('Arial','B',13);
$pdf->SetXY(50,10);
$pdf->Cell(90,6,'AGLO CANTOS');

$pdf->SetFont('Arial','',9);
$pdf->SetXY(50,16);
$pdf->Cell(90,5,'Direccion: Calle 51 Sur #16A - 37');
$pdf->SetXY(50,21);
$pdf->Cell(90,5,'Telefono: 311 492 8797');

/* ========= BLOQUE FACTURA ========= */
$pdf->SetXY(140,10);
$pdf->SetFont('Arial','B',12);
$pdf->Cell(60,7,'FACTURA DE VENTA',1,2,'C');

$pdf->SetFont('Arial','',9);
$pdf->Cell(60,6,'No. '.$factura['id_factura'],1,2,'C');
$pdf->Cell(60,6,'Fecha: '.$factura['fecha_venta'],1,2,'C');

$pdf->Ln(6);

/* ========= CLIENTE ========= */
$pdf->SetFont('Arial','B',10);
$pdf->Cell(0,6,'DATOS DEL CLIENTE',0,1);

$pdf->SetFont('Arial','',9);
$pdf->Cell(25,6,'Nombre:');
$pdf->Cell(90,6,$factura['nombre'],0,1);

$pdf->Cell(25,6,'Direccion:');
$pdf->Cell(120,6,$factura['direccion'],0,1);

$pdf->Cell(25,6,'Telefono:');
$pdf->Cell(60,6,$factura['telefono'],0,1);

$pdf->Ln(4);
/* ========================================================= */
/* ================== TABLA FACTURA REAL =================== */
/* ========================================================= */

/* ========================================================= */
/* ================== TABLA SOLO COLUMNAS ================== */
/* ========================================================= */

$startY = $pdf->GetY();
$pdf->Line(10,$pdf->GetY(),200,$pdf->GetY());
/* ENCABEZADOS */
$pdf->SetFont('Arial','B',9);
$pdf->Cell(90,7,'Descripcion',0,0,'L');
$pdf->Cell(20,7,'Cant.',0,0,'C');
$pdf->Cell(35,7,'V. Unitario',0,0,'C');
$pdf->Cell(45,7,'Total',0,1,'C');

/* Línea debajo encabezado */
$pdf->Line(10,$pdf->GetY(),200,$pdf->GetY());

$pdf->SetFont('Arial','',9);
$subtotal = 0;

while ($row = $productos->fetch_assoc()) {

    $total_linea = $row['cantidad'] * $row['precio_venta'];
    $subtotal += $total_linea;

    $pdf->Cell(90,7,$row['nombre'],0,0,'L');
    $pdf->Cell(20,7,$row['cantidad'],0,0,'C');
    $pdf->Cell(35,7,number_format($row['precio_venta'],0,',','.'),0,0,'R');
    $pdf->Cell(45,7,number_format($total_linea,0,',','.'),0,1,'R');
}

/* Línea final inferior del cuerpo */
$pdf->Line(10,$pdf->GetY(),200,$pdf->GetY());

/* ========================================================= */
/* ================== COLUMNAS VERTICALES ================== */
/* ========================================================= */

$tabla_fin = $pdf->GetY();

$pdf->Line(10,  $startY, 10,  $tabla_fin);
$pdf->Line(100, $startY, 100, $tabla_fin);
$pdf->Line(120, $startY, 120, $tabla_fin);
$pdf->Line(155, $startY, 155, $tabla_fin);
$pdf->Line(200, $startY, 200, $tabla_fin);

/* ========================================================= */
/* ===================== BLOQUE TOTAL ====================== */
/* ========================================================= */

$pdf->Ln(4);
$pdf->SetFont('Arial','B',11);
$pdf->Cell(145,8,'TOTAL A PAGAR:',0,0,'R');
$pdf->Cell(45,8,number_format($subtotal,0,',','.'),1,1,'R');


/* ========================================================= */
/* ===================== FIRMAS ============================ */
/* ========================================================= */

$pdf->Ln(12);
$pdf->SetFont('Arial','',9);
$pdf->Cell(95,6,'Firma Cliente: ___________________________',0,0);
$pdf->Cell(0,6,'Firma Vendedor: ___________________________',0,1);

/* ========================================================= */
/* ====================== PIE ============================== */
/* ========================================================= */

$pdf->Ln(6);
$pdf->SetFont('Arial','',8);
$pdf->MultiCell(0,4,
"Factura generada por sistema.\n".
"No responsable de IVA.\n".
"No se aceptan devoluciones despues de 5 dias habiles."
);

$pdf->Output();
?>
