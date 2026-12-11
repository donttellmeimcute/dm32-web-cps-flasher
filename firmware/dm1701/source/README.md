# Baofeng DM-1701 · Experimental

## Lectura de batería · v26.12b11

[El cambio de batería](battery-poll.patch) toma una lectura al iniciar y después cada 60 segundos.
Las lecturas bajas o fallidas se vuelven a comprobar cada segundo. La primera detección puede
tardar un minuto y se aplaza durante la transmisión y los 3 segundos siguientes.

Port del firmware de XE1POC para el DM-1701. Usa la placa STM32F405 de RadioFoundry, el módem HR_C6000 y el transceptor AT1846S, con el mapa de pines, la pantalla y la calibración del DM-1701. El arranque, el audio, la potencia y la interoperabilidad por RF requieren pruebas en un equipo físico.

La imagen incluye FM, DMR (con Tier III), P25 fase 1 (con seguimiento troncal en recepción), NXDN48/96, YSF, M17 y D-STAR. Incluye DES-OFB en P25, el scrambler de NXDN, APRS, MDC-1200, CW experimental sobre FM, Monitor Scan, gráfica RSSI y seguimiento satelital por TLE. El DM-1701 trae de fábrica los pines para un módulo GPS opcional.

El AT1846S carece de recepción AM aeronáutica y el DM-1701 carece de receptor de FM comercial. M17 usa Codec 2 de punto fijo para ajustarse a la RAM. Para M17 y D-STAR, el HR_C6000 aproxima los pulsos de transmisión con el filtro de DMR. La compilación omite la red USB, SFR y el hotspot de dúplex dividido para dejar memoria disponible. Conserva USB CDC para CPS y el hotspot convencional.

YSF usa un canal de 12.5 kHz para V/D-1, DN, VW y Data FR. El selector muestra una sola opción YSF. Los canales guardados toman el perfil de desviación normal aunque se hayan programado como Narrow.

## Talk Around y D-STAR · v26.12b10

Asigna **Talk Around** en **Ajustes → Teclas programables** a una pulsación corta o larga. La opción permite responder directamente por la frecuencia de recepción de un canal FM o DMR. Mantén presionada **Atrás** en Inicio para abrir el VFO guardado.

D-STAR recupera encabezados de voz recibidos después del inicio de la llamada y conserva el sufijo del indicativo en el historial. El módem HR_C6000 conserva su filtro de transmisión. Gracias a 9V1BF por ayudar a mejorar D-STAR.

## Audio digital en recepción · v26.12b9

La reproducción de voz digital usa la FIFO de audio del HR_C6000 cuando el módem entrega muestras FM al demodulador. El cambio adapta al DM-1701 y al RT84 la ruta del [port TYT verificado en el RT3S](https://github.com/donttellmeimcute/MD-UV390-firmware/commit/4dac6f04a24ccf8ebb56c1ce47777ef79697da88). Incluye el control de cola y el drenado de audio al terminar la llamada. La confirmación de recepción D-STAR y YSF en estos dos modelos sigue pendiente.

## Identificación y posición en YSF · v26.12b6

Para una llamada directa a un Yaesu, configura **DN**, desviación **Wide** (normal), destino **ALL** y DG-ID **00** en ambos equipos. Guarda tu indicativo en **Radio → YSF → Source call sign** del CPS y escribe el codeplug.

El radio envía el indicativo incluso con el GPS apagado. Para transmitir también tus coordenadas, activa **Ajustes → Ubicación → Enviar en llamadas YSF** y selecciona una fuente válida. Puedes usar una posición fija en un equipo sin módulo GPS. El Yaesu receptor necesita conocer su propia posición para calcular la distancia.

## Escaneo de las bandas de recepción · v26.12b5

El barrido VFO recorre por defecto todas las bandas de recepción activas y salta los huecos entre ellas. Monitor Scan ofrece **All RX bands** como selección inicial y admite los tramos de recepción extendida. Un rango definido por el usuario también puede cruzar bandas; el paso y los límites se respetan al saltar un hueco.

En el DM-1701, las bandas normales son 136–174 y 400–480 MHz. Con RX extendido activado, la recepción abarca 134–174, 200–260 y 400–520 MHz. La disponibilidad de estas bandas procede del AT1846S y de la tabla de la placa. Los límites de transmisión se conservan.

Al cancelar o pulsar PTT mientras sigue buscando, el VFO recupera su frecuencia, separación de transmisión y modo originales.

Esta versión conserva las correcciones de transmisión Tier III de `v26.12b4`.

## Corrección de transmisión DMR Tier III · v26.12b4

El control de acceso de Tier III conserva el timeslot y la temporización de la estación base al pasar del canal de control al canal concedido para la llamada. Las transmisiones troncales ya autorizadas no envían una activación de repetidor Tier II ni reintentan esa activación si falta sincronización. El módem sigue esperando una alineación válida antes de transmitir.

La selección de timeslot del contacto, una selección manual o el atajo de timeslot no sustituyen el slot indicado por el sistema. El Radio ID configurado para ese sistema sirve también cuando el ID global está vacío.

Si el módem rechaza inmediatamente un envío de control, se limpia el estado pendiente para que el siguiente intento y los cambios de canal puedan continuar.

Los parches y las regresiones se incluyen junto a la receta de compilación. Se han comprobado en simulaciones de radio, pila DMR y módem, y con compilación ARM y revisión de pilas. La interoperabilidad por RF requiere probarlo en un radio físico con un sistema Tier III.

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

La compilación usa DM32-nxdn-p25 en `f72c12bd`, RadioFoundry en `e89121e9` y los parches de este directorio en este orden: [port](port.patch), [perfil YSF](ysf-hotspot-profile.patch), [tema negro/naranja](black-orange-theme.patch), [tono TX de D-STAR](dstar-tx-eq.patch), [parámetros de concesión Tier III](tier3-grant-parameters.patch), [acceso alineado Tier III](tier3-access-alignment.patch) [finalización del envío de control](tier3-send-completion.patch) y [escaneo de las bandas RX](scanner-all-rx-bands.patch). Los ajustes de audio y color adaptan los cambios compartidos de `82dc0e33` a la base anterior. Los cambios de las pilas y el decodificador de punto fijo se adaptaron del port MD-UV390 de XE1POC. El enlazador limita la aplicación a los sectores 3–9. La compilación ejecuta las regresiones de radio, DMR, Tier III, escaneo, receptores AM/FM comercial e interfaz, y comprueba las pilas; el empaquetado valida los rangos y excluye los sectores 10–11 del códec.

El parche de escaneo adapta el cambio compartido a esta base: conserva su comportamiento de inicio de un rango explícito y las funciones disponibles del port.

El archivo generado `provenance.json` registra los commits de base y el SHA-256 de cada parche local. Los campos `git_full` y `git_time` del manifiesto identifican la base DM32; la versión y los hashes identifican esta compilación modificada. El commit de base por sí solo no contiene los parches locales.

El wrapper fija `SOURCE_DATE_EPOCH=1796500894` para conservar los campos de fecha y hora CPS del b5 publicado (`2026-12-05 20:01:34`), que procedían de `__DATE__` y `__TIME__`. El valor queda registrado en `provenance.json`; permite reconstruir la misma imagen byte por byte sin cambiar los campos `git_full` y `git_time` de la base. También ejecuta `make check-run` para verificar que todas las pruebas registradas pertenecen a un grupo automático.

[Fuente DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/f72c12bdd51845379db373ddcb5a7e7f4395e67c) · [RadioFoundry](https://github.com/RadioFoundry/RadioFoundry/tree/e89121e97a314f0ddd0475f848713ba10710d7db) · [Port MD-UV390](https://github.com/donttellmeimcute/MD-UV390-firmware/tree/64dc6a14)

## AUTO digital reception

Select **AUTO** in the VFO mode tile or the memory channel editor, then tune to a digital voice or control frequency. AUTO probes the decoders included in the installed build. In **Tools → Frequency Scan**, the held signal shows the detected mode, signaling identifiers and the control or voice frequency when available. **Save RX Only** stores the frequency as an AUTO memory. Add that memory through the zone editor.

AUTO uses the radio's receive-only interlock. The DMR Tier III follower can use a matching programmed control channel and its logical channel table. It can also follow an absolute frequency grant. P25 Phase 1 uses its identifier tables. NXDN Type-C uses site broadcasts where frequency assignments are available. An unresolved grant stays on the control frequency. A saved AUTO memory reacquires the system when selected. PTT and subscriber access are disabled while AUTO owns the receiver.

The host simulator exercises invalid control CRCs, an unlisted talkgroup, a missing mapping, an absolute grant on another frequency, PTT during a call, loss of signal, and return to the original VFO. Phase 2 TDMA voice is unavailable in this decoder. Field checks are still needed for acquisition time, weak signals, audio and grant following on each board and modem revision. A single receiver probes modes sequentially and may miss short transmissions.

### Entering a missing grant channel

Open **Tools → Frequency Scan** while AUTO is receiving a control channel, then select **Missing channel**. In **Map channel**, press OK, enter the voice frequency in MHz and press OK again. The radio stores up to eight receive mappings per control frequency, keyed by protocol and by the complete grant channel number. Selecting the same control frequency in the VFO or a saved AUTO memory uses the same entries. Existing programmed plans and broadcast identifiers still work. P25 overrides are for Phase 1 FDMA. An advertised TDMA grant remains unsupported.
