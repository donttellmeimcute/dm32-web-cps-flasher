# Baofeng DM-1701 · Experimental

Port del firmware de XE1POC para el DM-1701. Usa la placa STM32F405 de RadioFoundry, el módem HR_C6000 y el transceptor AT1846S, con el mapa de pines, la pantalla y la calibración del DM-1701. El arranque, el audio, la potencia y la interoperabilidad por RF requieren pruebas en un equipo físico.

La imagen incluye FM, DMR (con Tier III), P25 fase 1 (con seguimiento troncal en recepción), NXDN48/96, YSF, M17 y D-STAR. Incluye DES-OFB en P25, el scrambler de NXDN, APRS, MDC-1200, CW experimental sobre FM, Monitor Scan, gráfica RSSI y seguimiento satelital por TLE. El DM-1701 trae de fábrica los pines para un módulo GPS opcional.

El AT1846S carece de recepción AM aeronáutica y el DM-1701 carece de receptor de FM comercial. M17 usa Codec 2 de punto fijo para ajustarse a la RAM. Para M17 y D-STAR, el HR_C6000 aproxima los pulsos de transmisión con el filtro de DMR. La compilación omite la red USB, SFR y el hotspot de dúplex dividido para dejar memoria disponible. Conserva USB CDC para CPS y el hotspot convencional.

YSF usa un canal de 12.5 kHz para V/D-1, DN, VW y Data FR. El selector muestra una sola opción YSF. Los canales guardados toman el perfil de desviación normal aunque se hayan programado como Narrow.

## Ajustes de audio y pantalla · v26.12b3

Esta versión incorpora los ajustes compartidos de [DM32-nxdn-p25 `82dc0e33`](https://github.com/donttellmeimcute/DM32-nxdn-p25/commit/82dc0e338316430a7db650a18bfd5a26917e370d) sobre la base y el port del DM-1701:

- **Settings → Talk & listen → D-STAR TX tone:** `Normal`, `Low cut` y `Bright`. `Normal` conserva el procesamiento anterior. Los otros perfiles reducen graves antes de codificar la voz y conservan la protección de nivel del micrófono. La selección se guarda y se aplica al iniciar la siguiente transmisión D-STAR. El resultado audible en un Icom requiere comparación con radios reales.
- **Settings → Display → Theme → Black/orange:** fondo negro con letras y números naranja en Home y menús. Los colores personalizados anteriores se conservan para cuando selecciones otro tema.

Los ajustes conservan la disposición de los datos guardados. No cambian los pines, las tablas de potencia, la calibración ni los modos de la imagen anterior. Se mantienen los avisos de autoría de lyra XE1POC y de The RadioFoundry Authors.

## Instalación

1. Exporta el codeplug con el CPS y guarda el archivo de firmware de fábrica de tu DM-1701 para poder restaurarlo.
2. En el flasher, abre **Instalar** y elige **Baofeng DM-1701**. La imagen se distribuye sin AMBE. Si instalas desde el firmware de fábrica, elige tu archivo original para que el flasher obtenga la clave de DFU y, si lo seleccionas, el códec.
3. Apaga el equipo, conecta el cable USB y enciéndelo mientras mantienes presionados PTT y SK1 (el botón justo encima de PTT). Suelta los botones cuando el equipo esté en DFU con la pantalla apagada y sigue los pasos del flasher.
4. Para volver al firmware original, utiliza **Ayuda → Recuperar → Firmware original** y selecciona el archivo del DM-1701. Restaura el codeplug con el CPS.

## Compilación

Ejecuta estos comandos desde la raíz del flasher con Git, Python 3.11+, Make y Arm GNU Toolchain con newlib. La imagen de esta versión se compiló con Arm GNU Toolchain 14.3.Rel1.

```sh
python3 firmware/dm1701/source/build.py --out dist/dm1701
cd dist/dm1701
sha256sum --check SHA256SUMS
```

Usa `--cross /ruta/arm-none-eabi-` si la cadena de herramientas no está en `PATH`. La opción `--work /ruta/directorio-vacio` conserva el código preparado y los resultados de compilación para revisarlos, incluso si falla una comprobación.

La compilación usa DM32-nxdn-p25 en `f72c12bd`, RadioFoundry en `e89121e9` y los parches de este directorio en este orden: [port](port.patch), [perfil YSF](ysf-hotspot-profile.patch), [tema negro/naranja](black-orange-theme.patch) y [tono TX de D-STAR](dstar-tx-eq.patch). Los dos últimos adaptan los ajustes compartidos de `82dc0e33` a la base anterior. Los cambios de las pilas y el decodificador de punto fijo se adaptaron del port MD-UV390 de XE1POC. El enlazador limita la aplicación a los sectores 3–9. La compilación comprueba las pilas; el empaquetado valida los rangos y excluye los sectores 10–11 del códec.

[Fuente DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/f72c12bdd51845379db373ddcb5a7e7f4395e67c) · [RadioFoundry](https://github.com/RadioFoundry/RadioFoundry/tree/e89121e97a314f0ddd0475f848713ba10710d7db) · [Port MD-UV390](https://github.com/donttellmeimcute/MD-UV390-firmware/tree/64dc6a14)
