# Editor de PDF 📄✨

Una aplicación de escritorio rápida y ligera para visualizar, editar y anotar archivos PDF. Construida con tecnologías web utilizando [Electron](https://www.electronjs.org/), [PDF.js](https://mozilla.github.io/pdf.js/) para el renderizado, y [pdf-lib](https://pdf-lib.js.org/) para la manipulación y exportación de documentos.

## 🚀 Características Principales

### Visualización y Navegación
- Visor de PDF fluido y rápido.
- Panel lateral de miniaturas (thumbnails) para navegación rápida.
- Soporte para Zoom (acercar, alejar, ajustar a la página, ajustar al ancho).
- Atajos de teclado para facilitar el uso y la lectura.

### Herramientas de Edición y Anotación
- **Selección**: Mueve, copia (`Ctrl+C`), pega (`Ctrl+V`) o elimina (`Supr`) cualquier anotación.
- **Texto**: Añade cuadros de texto con selección de fuentes (Helvetica, Times, Courier), tamaños, colores y estilos (Negrita/Cursiva). Soporte para edición en vivo con doble clic.
- **Resaltador**: Subraya o destaca pasajes importantes con colores personalizables.
- **Dibujo Libre (Lápiz)**: Toma notas a mano alzada o dibuja sobre el documento.
- **Formas**: Inserta círculos y rectángulos con bordes y rellenos configurables.
- **Tachado (Redact)**: Oculta de forma permanente información sensible con bloques negros o blancos.
- **Imágenes**: Inserta imágenes locales (PNG, JPG) redimensionables dentro de tu documento.

### Gestión de Páginas y Exportación
- **Rotar páginas**: Gira páginas individuales 90º.
- **Manipulación**: Inserta páginas en blanco, elimina páginas sobrantes o extrae una página como un PDF nuevo.
- **Fusión**: Une múltiples archivos PDF de forma sencilla.
- **Exportación**: Guarda el PDF modificado conservando tus anotaciones vectoriales o exporta la página actual como una imagen PNG.

## 🛠️ Tecnologías

- **[Electron](https://www.electronjs.org/)**: Framework para aplicaciones de escritorio.
- **[PDF.js](https://mozilla.github.io/pdf.js/)**: Motor de renderizado de Mozilla para visualizar los PDFs con alta fidelidad.
- **[pdf-lib](https://pdf-lib.js.org/)**: Librería para leer, crear y modificar PDFs de forma nativa desde JavaScript (incrustando las anotaciones directamente en el archivo).

## 📦 Instalación y Uso Local

Para poder ejecutar este proyecto en tu entorno local, asegúrate de tener [Node.js](https://nodejs.org/) instalado.

1. **Clona el repositorio**
   ```bash
   git clone https://github.com/tu-usuario/editor-pdf.git
   cd editor-pdf
   ```

2. **Instala las dependencias**
   ```bash
   npm install
   ```

3. **Inicia la aplicación**
   ```bash
   npm start
   ```

## ⌨️ Atajos de Teclado

- `Ctrl + O`: Abrir archivo
- `Ctrl + S`: Guardar
- `Ctrl + Shift + S`: Guardar como
- `Ctrl + Z` / `Ctrl + Y`: Deshacer / Rehacer
- `Ctrl + C` / `Ctrl + V`: Copiar y pegar anotaciones
- `Supr` / `Retroceso`: Borrar elemento seleccionado
- `Ctrl + Rueda del ratón`: Hacer Zoom
- `F9`: Alternar panel de miniaturas
- Letras rápidas (sin pulsar nada más):
  - `S`: Selección
  - `T`: Texto
  - `H`: Resaltado
  - `P`: Lápiz
  - `F`: Formas
  - `R`: Tachado
  - `I`: Imagen

## 📜 Licencia

Este proyecto es de código abierto y está disponible bajo los términos de la Licencia MIT.
