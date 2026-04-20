document.addEventListener("DOMContentLoaded", () => {
    const input = document.getElementById("searchInput");
    const idInput = document.getElementById("id_producto");
    const resultsContainer = document.getElementById("results");

    input.addEventListener("input", async () => {
        const query = input.value.trim();

        if (query.length === 0) {
            resultsContainer.innerHTML = ""; // Limpia resultados si no hay texto
            return;
        }

        try {
            // Hacer la solicitud al servidor
            const response = await fetch(`search.php?q=${encodeURIComponent(query)}`);
            const results = await response.json();

            console.log(results); // Verificar datos en la consola del navegador

            // Mostrar los resultados en la lista
            resultsContainer.innerHTML = results
                .map(item => 
                    `<li data-id="${item.id_producto}">
                        ${item.nombre} - Precio Compra: $${Number(item.precio_compra).toLocaleString('es-CO')} - ${item.stock.toFixed(3)}
                    </li>`
                )
                .join("");

            // Agregar evento click a cada elemento de la lista
            const listItems = resultsContainer.querySelectorAll("li");
            listItems.forEach(item => {
                item.addEventListener("click", () => {
                    input.value = item.textContent.split(" - ")[0]; // Solo toma el nombre del producto
                    idInput.value = item.dataset.id; // Completa el ID en el otro input
                    resultsContainer.innerHTML = ""; // Limpia la lista
                });
            });
        } catch (error) {
            console.error("Error fetching search results:", error);
        }
    });
});
