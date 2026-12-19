# Compilar firmware en cinco idiomas

[English instructions](README.en.md)

Para instalar **Full** en inglés, selecciona el modelo, **Full** y luego **English** en el idioma del firmware. Los cinco idiomas están disponibles para cada perfil publicado. No hace falta compilar ninguna de las combinaciones de modos digitales del catálogo.

La descarga incluye las imágenes ya compiladas. Para usarlas abre **Abrir flasher.cmd** en Windows o ejecuta **python3 tools/serve_flasher.py** desde la raíz del proyecto. La instalación requiere un navegador con Web Serial o WebUSB, según la radio. Antes de escribir verifica modelo, potencia y banda. Conserva una copia del codeplug, la calibración y el firmware de fábrica.

En la cabecera se elige el idioma de la web. En **Instalar → Firmware** y en **Actualizar**, la variante y el idioma de la radio se seleccionan por separado. Al cambiar de idioma se descarta cualquier archivo previamente seleccionado. La web usa las imágenes verificadas del catálogo. Para combinaciones personalizadas sin imagen publicada muestra el comando de compilación local. La web no modifica un archivo externo que cargues manualmente.

| Código | Idioma |
| --- | --- |
| es | Español |
| en | English |
| ru | Русский |
| ja | 日本語 |
| ko | 한국어 |

En el DM-36, **Ajustes → Pantalla → Estilo visual → Rosa claro** activa la paleta clara de Bubbles.
En japonés, coreano y ruso, Bubbles usa los glifos de Unifont para medir y dibujar el texto.

En el editor de canales y en el VFO del DM-36, **NXDN Scrambler** aparece como **NXDN-S** después de NXDN 9600.
En el VFO, abre el menú rápido y usa **4** para elegir el modo, **3** para seleccionar el identificador de una clave cargada con el CPS y **9** para cambiar entre 4800 y 9600 bit/s. Sin una clave válida, NXDN-S bloquea la transmisión.

## Cobertura

| Modelo en el flasher | Identificador de compilación | Variantes |
| --- | --- | --- |
| Baofeng DM-32UV | dm32 | 34, incluidas las combinaciones de módulos |
| Baofeng DM-36 | dm36 | full, p25-phase2 |
| Baofeng DM-1701 | dm1701 | full |
| TYT MD-UV390 y Plus | mduv390-5w, mduv390-10w | full, por potencia |
| TYT MD-380 | md380-uhf, md380-vhf | full, por banda |
| TYT MD-9600 | md9600 | full (YSF, M17 y D-STAR), network (red USB y SFR) |
| Baofeng DM-1801 Pro | dm1801pro | full |
| Radioddity DB25-D PRO | db25d | full, [multimode (todos los modos) y ysf (C4FM)](../../firmware/db25d/source/README.md) |
| Retevis RT-10 | rt10 | Imagen original compartida, sin pantalla |
| Radtel RT-1000 Pro | rt1000 | Instalador independiente, BIN |
| Radtel RT-950 Pro | rt950 | Instalador independiente, BTF digital experimental |

Hay 47 perfiles con pantalla en el catálogo principal y dos instaladores Radtel. En ambos Radtel se traducen los menús y controles principales. Hay cadenas técnicas y pantallas secundarias en el idioma de origen. Los textos incluyen traducciones automáticas. Revisa la terminología y el ajuste en pantalla antes de distribuir una versión. No se han hecho pruebas físicas de estas imágenes.

## Generar imágenes

Usa Linux o WSL, preferentemente en una carpeta del sistema de archivos de Linux. Se necesitan Git, Python 3.11 o superior, GNU Make, GCC y G++ para las pruebas locales y los compiladores cruzados en PATH. Algunos pasos de Radtel invocan python y python3. Ambos deben apuntar a Python 3. La preparación descarga desde GitHub las revisiones fijadas y sus submódulos. No necesita una radio conectada.

| Placas | Compilador empleado |
| --- | --- |
| DM-32UV y DM-36 | csky-elf-gcc 14.3.0 |
| DM-1801 Pro y DB25-D | csky-elf-gcc 14.2.0 |
| MD-9600 full | xPack arm-none-eabi-gcc 14.2.1 con newlib-nano |
| Las demás con pantalla | arm-none-eabi-gcc 14.3.1 con newlib-nano |

Ejecuta estos ejemplos desde la raíz del flasher. La opción --cross admite también un prefijo absoluto que termine en guion. Sin --lang se generan los cinco idiomas de esa variante.

~~~sh
python3 tools/languages/build.py --board dm32 --variant full --lang es ru ja
python3 tools/languages/build.py --board dm36 --variant p25-phase2 --lang ko
python3 tools/languages/build.py --board mduv390-10w --lang en
python3 tools/languages/build.py --board md380-uhf --lang ja
python3 tools/languages/build.py --board dm32 --variant modes-ysf-m17 --lang ru
python3 tools/languages/radtel.py --board rt1000 --lang ja
python3 tools/languages/radtel.py --board rt950 --lang en es ru ja ko
~~~

Los identificadores válidos de placa y variante están en **data/releases.json**. Para listar todas las combinaciones del catálogo y recompilar una de ellas sin reemplazar el paquete local usa, por ejemplo,

~~~sh
python3 -c 'import json; print(*[(r["board"], r["variant"]) for r in json.load(open("data/releases.json"))["releases"]], sep="\n")'
python3 tools/languages/build.py --board dm32 --variant multimode --lang es --out dist
~~~

Para una selección de módulos del DM-32UV que no esté en el catálogo copia el comando ofrecido en **Personalizada**. El siguiente ejemplo omite los satélites. El resultado se guarda en **build/languages** para cargarlo como compilación propia. Las combinaciones siguen sujetas a las dependencias y límites de memoria del firmware.

~~~sh
python3 tools/languages/custom.py --lang ja --without satellite
~~~

Cada imagen incluye un idioma fijo para aprovechar el espacio disponible. Los archivos es.json, ru.json, ja.json y ko.json complementan las cadenas originales de RadioFoundry. Se conserva el catálogo español nativo donde hay traducciones vigentes. Los textos no traducibles conservan sus claves. Los subconjuntos de GNU Unifont 16.0.04 están en unifont.hex y unifont-jp.hex. Consulta UNIFONT-LICENSE.txt. Si amplías el catálogo añade también los caracteres necesarios. El formato compacto sirve para las etiquetas incluidas y no implementa Unicode general para nombres importados.

## Procedencia y validación

El constructor toma git_full, la placa física y las opciones de cada manifiesto. prepare.py descarga la revisión del [DM-32UV](https://github.com/donttellmeimcute/DM32-nxdn-p25), [DM-36](https://github.com/donttellmeimcute/DM36-firmware) o [MD-UV390](https://github.com/donttellmeimcute/MD-UV390-firmware), o usa los constructores incluidos en firmware/dm1701/source y firmware/md9600/source. Aplica los parches de la placa antes del cambio de idioma. La opción avanzada --tree requiere un árbol de compilación exclusivo, preparado para la placa y variante exactas, y lo modifica. No reutilices un árbol de otra configuración.

Los instaladores Radtel usan [RT-1000 Pro](https://github.com/donttellmeimcute/Radtel-rt-1000-pro/tree/aa941bad19f5a10a9ffd361ca78722b5e2608152) y [RT-950 Pro Web Flasher](https://github.com/donttellmeimcute/RT-950-Pro-Web-Flasher/tree/c532075639540c3903866f5a9c9a40bc2c80dab8). Las dependencias y revisiones están fijadas en prepare.py y radtel.py. Los créditos y licencias del RT-950 Pro se incluyen en flash/rt950/firmware. No se modifica el protocolo de escritura.

En el DM-32UV, GitHub Actions genera el paquete de idiomas con los manifiestos de cada versión publicada. El flasher conserva la versión anterior hasta verificar los cinco idiomas de cada perfil. El DM-36 y los dos modelos MD-UV390 regeneran sus imágenes de idioma cuando cambia el firmware de origen. Las pruebas de publicación validan también las opciones de hardware de cada variante.

La salida predeterminada de build.py se guarda en **firmware/languages/placa/variante/idioma** y actualiza el índice. La del RT-950 Pro y RT-1000 Pro queda en su propia carpeta. Si cambia una versión base hay que regenerar las variantes afectadas. Se comprueban la huella de la base, la variante y la versión para evitar mezclar imágenes. La opción --partial de index.py permite publicar sólo las disponibles tras retirar las carpetas obsoletas. En localhost la web usa el catálogo incluido.

Para validar la matriz completa usa Python y Node.js 24. Vuelve a generar el servicio de caché después de modificar la web.

~~~sh
python3 tools/languages/index.py
node --test generator/firmware-languages.test.mjs tests/phase2-flasher.test.mjs tests/custom-modes.test.mjs generator/rt1000-auto.test.mjs
python3 tools/make_pwa.py --worker-only
~~~

Cada compilación de RadioFoundry ejecuta stack-check y el empaquetado del proyecto. Algunos perfiles reducidos del DM-32UV requieren 128 o 192 bytes adicionales de pila durante el arranque. La reserva de memoria se incrementa en la misma cantidad y se mantienen las comprobaciones de tamaño. El resultado individual puede variar con el enlazado. Comprueba su propio manifiesto SHA-256.
