function buscarProducto(query) {
    // Solo buscar si el query tiene al menos 3 caracteres
    if (query.length < 3) {
        document.getElementById("sugerencias").innerHTML = "";
        return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open("GET", "buscar_producto.php?query=" + encodeURIComponent(query), true);

    // Mostrar un indicador de "Cargando..."
    const lista = document.getElementById("sugerencias");
    lista.innerHTML = "<li>Cargando...</li>";

    xhr.onload = function () {
        if (xhr.status === 200) {
            try {
                const resultados = JSON.parse(xhr.responseText);
                mostrarSugerencias(resultados);
            } catch (e) {
                console.error("Error al procesar la respuesta: ", e);
                lista.innerHTML = "<li>Error al procesar los datos</li>";
            }
        } else {
            console.error("Error en la solicitud: " + xhr.status);
            lista.innerHTML = "<li>Error al realizar la búsqueda</li>";
        }
    };

    xhr.onerror = function () {
        console.error("Error en la conexión o en la solicitud");
        lista.innerHTML = "<li>Error de conexión</li>";
    };

    xhr.send();
}

function mostrarSugerencias(productos) {
    const lista = document.getElementById("sugerencias");
    lista.innerHTML = ""; // Limpiar la lista de sugerencias

    if (productos.length === 0) {
        const item = document.createElement("li");
        item.textContent = "No se encontraron productos";
        lista.appendChild(item);
        return;
    }

    productos.forEach(producto => {
        const item = document.createElement("li");
        item.textContent = producto.nombre;

        // Al hacer clic en una sugerencia, llenar el campo de texto
        item.onclick = function () {
            document.getElementById("nombre_venta").value = producto.nombre;
            lista.innerHTML = ""; // Limpiar la lista de sugerencias después de la selección
        };

        lista.appendChild(item);
    });
}