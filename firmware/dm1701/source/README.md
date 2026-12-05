# Baofeng DM-1701 · Experimental

Port del firmware de XE1POC para el DM-1701. Usa la placa STM32F405 de RadioFoundry, el módem HR_C6000 y el transceptor AT1846S, con el mapa de pines, la pantalla y la calibración del DM-1701. El arranque, el audio, la potencia y la interoperabilidad por RF requieren pruebas en un equipo físico.

La imagen incluye FM, DMR (con Tier III), P25 fase 1 (con seguimiento troncal en recepción), NXDN48/96, YSF, M17 y D-STAR. Incluye DES-OFB en P25, el scrambler de NXDN, APRS, MDC-1200, CW experimental sobre FM, Monitor Scan, gráfica RSSI y seguimiento satelital por TLE. El DM-1701 trae de fábrica los pines para un módulo GPS opcional.

El AT1846S carece de recepción AM aeronáutica y el DM-1701 carece de receptor de FM comercial. M17 usa Codec 2 de punto fijo para ajustarse a la RAM. Para M17 y D-STAR, el HR_C6000 aproxima los pulsos de transmisión con el filtro de DMR. La compilación omite la red USB, SFR y el hotspot de dúplex dividido para dejar memoria disponible. Conserva USB CDC para CPS y el hotspot convencional.

YSF usa un canal de 12.5 kHz para V/D-1, DN, VW y Data FR. El selector muestra una sola opción YSF. Los canales guardados toman el perfil de desviación normal aunque se hayan programado como Narrow.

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

La compilación usa DM32-nxdn-p25 en `f72c12bd`, RadioFoundry en `e89121e9` y los parches de este directorio. Los cambios de las pilas y el decodificador de punto fijo se adaptaron del port MD-UV390 de XE1POC. El enlazador limita la aplicación a los sectores 3–9. El empaquetado valida los rangos y excluye los sectores 10–11 del códec. [Parche del port](port.patch)

[Fuente DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/f72c12bdd51845379db373ddcb5a7e7f4395e67c) · [RadioFoundry](https://github.com/RadioFoundry/RadioFoundry/tree/e89121e97a314f0ddd0475f848713ba10710d7db) · [Port MD-UV390](https://github.com/donttellmeimcute/MD-UV390-firmware/tree/64dc6a14)
