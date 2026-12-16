# STR - Despiece automático de SketchCut

Esta versión integra el despiece directamente en:

- **Ventas > Venta facturada** (`FACTURA_VENTA`).
- **Ventas a Crédito** (`VENTA_CREDITO`).

## Qué hace

1. Permite adjuntar el PDF original generado por SketchCut.
2. Lee el resumen del PDF, la tabla **Partes** y las páginas **Piezas en el tablero**.
3. Detecta automáticamente:
   - tamaño del tablero;
   - cantidad de láminas;
   - cantidad de piezas;
   - largo, ancho, cantidad y rotación de cada pieza;
   - número de página correspondiente a cada plano.
4. Muestra un input de descripción para cada lámina.
5. Guarda el PDF original y la información estructurada en MySQL.
6. Genera dos documentos:
   - **Factura + medidas**, para entregar al cliente.
   - **Orden de corte**, con una portada y cada plano original rotulado automáticamente.

## Archivos principales agregados

- `backend/routes/despieces.js`
- `backend/services/sketchcutParser.js`
- `backend/migrations/20260802_despieces.sql`
- `backend/scripts/migrate_despieces.js`
- `frontend/src/components/DespieceSketchCut.jsx`

## Activación manual

MySQL debe estar iniciado y el archivo `.env` del proyecto debe apuntar a la base correcta.

Desde la raíz del proyecto:

```powershell
Set-Location "C:\Users\Keiner Astos\OneDrive\Desktop\azure\ACN-str\backend"
npm install
npm run migrate:despieces

Set-Location "C:\Users\Keiner Astos\OneDrive\Desktop\azure\ACN-str\frontend"
npm install
npm run build

Set-Location "C:\Users\Keiner Astos\OneDrive\Desktop\azure\ACN-str\backend"
node server.js
```

También puede ejecutarse `APLICAR_DESPIECE_STR.ps1` desde el paquete entregado. El script hace respaldo de los archivos modificados, copia la implementación, instala dependencias, ejecuta la migración y construye el frontend.

## Dependencias nuevas del backend

- `pdfjs-dist`: lectura y extracción página por página.
- `pdf-lib`: composición de la orden de corte usando las páginas originales.

El `package-lock.json` entregado ya incluye estas dependencias. Para aplicar la actualización sobre el proyecto actual se recomienda `npm install`, de forma que npm conserve y complete las dependencias del entorno local.

## Tablas nuevas

- `despieces`
- `despiece_piezas`
- `despiece_laminas`

El vínculo con la factura se realiza mediante `documento_tipo + documento_id`, lo que permite usar el mismo módulo tanto para venta facturada como para venta a crédito.

## Almacenamiento

Los PDF originales quedan en:

```text
backend\storage\despieces
```

La carpeta se crea automáticamente. No debe publicarse como carpeta estática; los archivos se consultan mediante rutas autenticadas. En un servidor se puede definir `DESPIECES_STORAGE_DIR` en el `.env` para usar una ruta persistente distinta.

## Validaciones

- Solo acepta archivos PDF de hasta 30 MB.
- Verifica que el documento contenga texto de SketchCut.
- Verifica que existan páginas de planos.
- Compara la cantidad reportada en el resumen con la suma extraída de la tabla.
- No inventa medidas: cuando hay una diferencia muestra una advertencia para revisión.
- Reemplazar el despiece de una factura elimina los registros y el archivo anterior.

## Nota sobre el formato del PDF

El lector está diseñado para los PDF originales exportados por SketchCut, como los ejemplos entregados. Un PDF convertido completamente en fotografía o escaneado sin texto seleccionable no puede extraerse automáticamente con esta versión.
