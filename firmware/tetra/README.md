# TETRA RX · XE1POC

En el [flasher](https://donttellmeimcute.github.io/dm32-web-cps-flasher/flash/) elige tu modelo. Para **DM-32UV y DM-36** selecciona **TETRA RX + LoRa APRS · Experimental**. En DM-1801 Pro y DB25-D PRO DBB la opción sigue siendo **TETRA RX · Experimental**. Conserva un respaldo completo. Antes de la escritura elige el ZIP oficial de ETSI sin extraer o continúa sin voz. Los datos se procesan en el navegador para esta instalación. Solo se escucha voz en claro. El kit manual contiene la imagen original sin las tablas. PTT queda bloqueado en TETRA.

En **VFO → Ajustes rápidos → 4 (Modo)** selecciona **TETRA TMO** para red o **TETRA DMO** para directo. Puedes cambiar de frecuencia, volver a FM y guardar canales desde el editor de la radio. El botón **5** abre la herramienta TETRA con la frecuencia seleccionada. Con OK puedes buscar, filtrar grupos o guardar hasta 16 memorias de la herramienta. Con # ves información adicional. Al salir vuelves al canal o VFO. El tema Bubbles usa la misma vista de recepción en color.

En el [CPS](https://donttellmeimcute.github.io/dm32-web-cps-flasher/codeplug/), abre **Canales → TETRA**, agrega el nombre y la frecuencia RX, elige **TETRA TMO** o **TETRA DMO** y añade el canal a una zona. Los archivos CSV usan esos mismos nombres. El perfil anuncia TETRA al conectarse. Sin radio también se pueden preparar canales. Para usarlos en el equipo instala la variante **TETRA RX** actualizada. Las imágenes anteriores con la herramienta independiente no reconocen estos dos tipos de canal.

Los identificadores del codeplug son 12 para TMO y 13 para DMO. Usan una etiqueta sin parámetros y un registro base DMR de solo recepción, sin desplazamiento. Los canales TETRA quedan fuera del escaneo convencional y la doble escucha. Para buscar portadoras usa la herramienta TETRA.

El DM-1801 Pro usa el diseño compacto. Las compilaciones se han probado con simuladores y señales generadas. Falta validarlas en radios físicos.

## LoRa APRS y sintonía en FM

En el DM-32UV o el DM-36 sal de TETRA, cambia a FM y abre **Herramientas → LoRa APRS**. Pulsa **#** para elegir la frecuencia, el formato y el intervalo de balizas. Configura un indicativo y una posición válida antes de enviar. El intervalo automático viene apagado. Usa **OK** para ver una estación y **#** en su ficha para abrir un mensaje. Al salir se libera el receptor. TETRA y LoRa se usan por turnos.

Una baliza LoRa larga puede superar los cuatro segundos. Para evitar que el temporizador de vigilancia (watchdog) reinicie el equipo durante el envío, el firmware renueva el temporizador al empezar la trama y cada segundo mientras avanza la transmisión. Las pruebas de recepción incluyen balizas de 112 y 120 bytes con el prefijo APRS.

Para escuchar APRS analógico, elige la frecuencia en **Herramientas → APRS**. Activa **Recepción APRS** y **Sintonía auto. APRS**. El receptor cambia a esa frecuencia al quedar libre y recupera el canal de voz al pulsar PTT. Desactiva cualquiera de las dos opciones para volver a la escucha normal.

El firmware detecta la variante RF y aplica la polaridad y la escala de desviación correspondientes al FD6818. La comprobación de tramas y cambio de modo se hizo en simulación. Falta verificar el rendimiento de radiofrecuencia en equipos físicos.

## Modo directo en DM-32UV y DM-36

En un canal o VFO con desplazamiento, pulsa **Quick → 9** o asigna **Modo directo** en **Ajustes → Teclas**. Funciona en FM, DMR y P25 convencional. La radio transmite en la frecuencia que ya escucha. Repite la pulsación para volver al repetidor. El canal guardado conserva su configuración.

En **FM**, la recepción mantiene su CTCSS o DCS al activar Direct y al soltar PTT. En **P25**, Direct conserva el grupo o destinatario y usa el NAC de recepción para transmitir. Si ese NAC es comodín, usa el de transmisión. Si ambos lo son, usa 0x293. Los canales troncales y de solo recepción quedan excluidos.

Para escuchar continuamente el canal de voz, deja desactivada **Sintonía auto. APRS**. Si la activas, el receptor libre sigue pasando a la frecuencia de APRS.

## Código fuente y reproducción

| Equipo | Código exacto | Compilación con C-SKY GCC 14.2 |
| --- | --- | --- |
| DM-32UV | [DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/98f42d58a8d28e6517c8cfbad9c072c2fb7c858f) | `python3 tools/build_current.py --tetra` |
| DM36 | [DM36-firmware](https://github.com/donttellmeimcute/DM36-firmware/tree/98301b23724f8e6b219ab4f662162ecf3662bab5) | `python3 tools/build_current.py --board dm36 --tetra` |
| DM-1801 Pro | [DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/b59bcb81ab2476d79a5d39b7f6f33ea96c2dde74) | `python3 tools/build_current.py --tetra --tetra-board dm1801pro` |
| DB25-D PRO DBB | [Controlador y receta móvil](../db25d/source/tetra.py) y [cambios](../db25d/source/tetra.patch) | `python3 firmware/db25d/source/tetra.py` desde el flasher |

Genera el manifiesto en cada árbol con `tools/release.py` usando la configuración de la compilación y el commit de la tabla. Coloca los resultados en carpetas dm32, dm36, dm1801pro y db25d bajo el mismo directorio. Ejecuta `node tools/install_tetra.mjs DIRECTORIO` desde la raíz del flasher y después `node --test tests/tetra*.test.mjs`. El instalador de catálogo rechaza imágenes que contienen tablas de voz o el códec.

La captura requiere el discriminador ancho de 32 kHz. La ecualización se basa en el DM-32UV. El DB25-D PRO solo habilita la toma al detectar ambos BK4819 del lote DBB. Guarda los registros de filtro y ancho de banda al entrar y los restaura al salir. Conserva la primera etapa del instalador móvil. Se usa una escala inicial de 1200 cuentas/kHz sin la ecualización del portátil. Hay que medir la ganancia y respuesta del discriminador en un DBB real. No se ha comprobado la decodificación de voz por RF en este modelo. Las placas HR_C6000 no exponen la captura ancha necesaria a través del controlador actual. No cargues imágenes de otro modelo.

## Créditos

[M17Forge de pyopower y colaboradores](https://github.com/pyopower/M17Forge/tree/3e383b9e04e423e4b1b18edf9c8d66117c0fd8e0), RadioFoundry, mbelib-neo de arancormonk y tetra-kit. Integración de lyra XE1POC. Paletas Bubbles de W5ADH. Consulta [NOTICE](../../NOTICE) y [GPL](../LICENSES/GPL-3.0-or-later.txt).
