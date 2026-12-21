# TETRA RX · XE1POC

En el flasher selecciona el modelo exacto y **TETRA RX · Experimental**. Conserva un respaldo completo. Antes de la escritura elige el ZIP oficial de ETSI sin extraer o continúa sin voz. Los datos se procesan en el navegador para esta instalación. Solo se escucha voz en claro. El kit manual contiene la imagen original sin las tablas. PTT queda bloqueado en TETRA.

Entra por **Herramientas → TETRA** o desde el selector de modo en VFO. Pulsa OK para elegir TMO o DMO, buscar, guardar memorias y filtrar grupos. Pulsa # para ver detalles. Bubbles sigue el tema activo en las pantallas de color. El DM-1801 Pro usa el diseño compacto. No se han verificado estas compilaciones en radios físicos.

## Código fuente y reproducción

| Equipo | Código exacto | Compilación con C-SKY GCC 14.2 |
| --- | --- | --- |
| DM-32UV | [DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/4a58fd65333adfeb1bb7700eedec481d1a1026bc) | `python3 tools/build_current.py --tetra` |
| DM36 | [DM36-firmware](https://github.com/donttellmeimcute/DM36-firmware/tree/a815bb37b34cb95d08cffc30f17525114ad842e1) | `python3 tools/build_current.py --board dm36 --tetra` |
| DM-1801 Pro | [DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/4a58fd65333adfeb1bb7700eedec481d1a1026bc) | `python3 tools/build_current.py --tetra --tetra-board dm1801pro` |

Genera el manifiesto en cada árbol con `tools/release.py` usando la configuración de la compilación y el commit de la tabla. Coloca los resultados en carpetas dm32, dm36 y dm1801pro bajo el mismo directorio. Ejecuta `node tools/install_tetra.mjs DIRECTORIO` desde la raíz del flasher y después `node --test tests/tetra*.test.mjs`. El instalador de catálogo rechaza imágenes que contienen tablas de voz o el códec.

La captura requiere el discriminador ancho de 32 kHz. La ecualización se basa en el DM-32UV. El DB25-D PRO requiere un controlador para su etapa de frecuencia intermedia y una ecualización propia. Las placas HR_C6000 no exponen la captura ancha necesaria a través del controlador actual. No cargues imágenes de otro modelo.

## Créditos

[M17Forge de pyopower y colaboradores](https://github.com/pyopower/M17Forge/tree/3e383b9e04e423e4b1b18edf9c8d66117c0fd8e0), RadioFoundry, mbelib-neo de arancormonk y tetra-kit. Integración de lyra XE1POC. Paletas Bubbles de W5ADH. Consulta [NOTICE](../../NOTICE) y [GPL](../LICENSES/GPL-3.0-or-later.txt).
