# Radioddity DB25-D PRO · Multimodo v26.12b15

## Primeros pasos

Abre el [flasher](https://donttellmeimcute.github.io/dm32-web-cps-flasher/flash/) y elige **Radioddity DB25-D PRO → Multimodo · Todos los modos (experimental)**. Si ya usas RadioFoundry, pulsa **Actualizar**, conecta el equipo y selecciona **Multimodo** en la lista de variantes. Comprueba que aparece **v26.12b15** y elige el idioma del radio.

Esta variante está destinada al modelo digital PRO, lote DBB. **Guarda una copia del firmware de fábrica, el codeplug y la calibración antes de instalar.** El arranque, el audio y la operación por radio siguen pendientes de pruebas físicas. Los lotes D64, D66 y D6T tampoco están verificados. No uses las imágenes en el DB25 analógico.

| Función | Cómo probarla |
| --- | --- |
| FM, DMR, P25 Fase 1, NXDN 4800/9600, YSF, M17 y D-STAR | En VFO pulsa P1 y elige el modo. También puedes editar un canal. |
| C4FM / YSF | Configura el indicativo y DG-ID. Comprueba por separado DN, VW y las respuestas de WIRES-X. |
| P25 Fase 2 | Solo recepción en canales P25T. La captura de audio TDMA usa el módem del móvil. |
| dPMR y AUTO | Solo recepción. Usa una memoria dPMR para probarla por separado. |
| APRS, MDC-1200 y POCSAG | APRS por DMR y recepción de APRS analógico y MDC-1200. Para POCSAG abre Datos RX en FM. |
| Otros | Radio FM de difusión, Morse, búsqueda de tonos, escaneo por frecuencia, hotspot DMR/M17 y seguimiento de satélites con TLE. |

El DB25-D PRO carece de recepción AM de banda aérea y esta versión no ofrece ACARS ni VDL2. Multimodo omite el servidor HTTP del radio para conservar el espacio reservado al códec. Siguen disponibles el CPS, el flasher web y la conexión PPP. **C4FM / YSF** v26.12b14 conserva el servidor interno y **Completa** sigue siendo la opción predeterminada. Para volver al firmware de fábrica usa **Restaurar** con el respaldo original.

## Multimode v26.12b15 in English

Open the [flasher](https://donttellmeimcute.github.io/dm32-web-cps-flasher/en/flash/) and select **Radioddity DB25-D PRO → Multimode · All modes (experimental)**. If already running RadioFoundry, use **Update**, connect the radio and choose **Multimode**. Confirm v26.12b15 and select the radio language. Back up your original firmware, calibration and codeplug first. This build targets digital PRO batch DBB. Boot, RF and audio need hardware testing. Older D64, D66 and D6T batches remain unverified. Do not install on an analog DB25.

Press **P1 → Mode** in the VFO or edit a memory for FM, DMR, P25 Phase 1, NXDN 4800/9600, C4FM/YSF, M17 or D-STAR. P25 Phase 2 on P25T channels, dPMR, AUTO, analog APRS, MDC-1200 and POCSAG are receive-only. The build also includes DMR APRS, broadcast FM, Morse, tone and frequency scanning, DMR/M17 hotspot and satellite TLE support. Airband AM, ACARS and VDL2 are unavailable. The mobile uses its own FM modulator, which lacks a verified path for transmitting analog data from the modem.

Multimode omits the embedded HTTP server to stay below the codec slot. The web flasher, CPS and PPP remain available. Select **C4FM / YSF** for the built-in HTTP server or **Full** for the default build.

## C4FM / YSF v26.12b14

## Instalación experimental

En el [flasher](https://donttellmeimcute.github.io/dm32-web-cps-flasher/flash/), elige **Radioddity DB25-D PRO → C4FM / YSF · experimental** y el idioma del radio. La variante **Completa** sigue disponible por separado.

- El objetivo es el modelo digital PRO, lote DBB. Los lotes D64, D66 y D6T siguen sin pruebas físicas. No instales esta imagen en el DB25 analógico.
- Guarda el respaldo original de tu equipo, la calibración y el codeplug. El flasher necesita el códec compatible de tu radio o de su firmware original. Las imágenes publicadas lo omiten.
- Configura tu indicativo en el CPS. Desde el VFO abre el menú rápido con **P1** y selecciona **Modo → YSF**, o edita un canal. Para una primera prueba usa **DN** y **DG-ID 00** con otra estación configurada igual. Si el repetidor utiliza otro DG-ID, usa el que corresponda.
- Prueba primero la recepción. Para enviar voz elige YSF explícitamente. AUTO es de solo recepción. Verifica por separado el audio DN y VW, los indicativos y las respuestas de WIRES-X.
- Para volver a la versión anterior elige **Completa** y selecciona el idioma. Para recuperar el firmware del fabricante usa **Restaurar** con tu respaldo original.

Las compilaciones y las pruebas de software pasaron. El arranque, la recepción, la transmisión y WIRES-X todavía requieren pruebas en el equipo físico. Al informar de un problema, indica lote, versión, tipo de voz, DG-ID y si ocurre al recibir o al transmitir.

## Experimental installation

Select **Radioddity DB25-D PRO → C4FM / YSF** and the radio language in the [flasher](https://donttellmeimcute.github.io/dm32-web-cps-flasher/en/flash/). This targets the digital PRO (DBB). Older D64, D66 and D6T batches remain untested. Do not use this image on an analog DB25.

Save your original firmware, calibration and codeplug before installation. The flasher needs the matching codec from your own radio or original firmware. Set your callsign in the CPS. In VFO press **P1 → Mode → YSF** or edit a channel. Start with **DN** and **DG-ID 00** on both radios, then match the DG-ID of your repeater. Check reception first. AUTO is receive-only. Select YSF explicitly to transmit. Test DN, VW, callsign display and WIRES-X responses separately. Boot and RF operation still need physical verification.

Select **Full** to return to the previous build. Use **Restore** with your original backup to return to stock.

## Rebuild from source

Work from the root of this repository on Linux with Git, Python 3.11+, Make, host GCC and C-SKY GCC 14.2.0 on PATH. Use a fresh work directory. The first command fetches pinned sources, runs the host tests and checks stack usage. The second builds all five languages. Add `--lang es` to build only Spanish.

```sh
python3 firmware/db25d/source/build.py --variant multimode --work build/db25d-multimode --out dist/db25d
python3 tools/languages/build.py --board db25d --variant multimode --tree build/db25d-multimode/firmware --out dist/languages
node --test generator/multiboard-auto.test.mjs
```

For v26.12b14, replace `multimode` with `ysf` in both commands and use a fresh work directory.

[Multimode provenance](../multimode-provenance.json) records both patches. [multimode.patch](multimode.patch) uses the shared Phase 2 receive stack with a timed baseband tap. The TDMA transmitter is disconnected from the HAL. The handheld-specific burst scheduling and diagnostic commands are excluded. The FM sample ring feeds receive decoders, and the dedicated tuner uses PTA7, PTA8 and the PTA19 audio gate. The standard mobile TX bands and PA calibration remain unchanged.

[YSF provenance](../ysf-provenance.json) pins the [digital voice source](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/ec37333f34570fe66c6a3d1bc080d60f5731c3b0), [RadioFoundry core](https://github.com/RadioFoundry/RadioFoundry/tree/e89121e97a314f0ddd0475f848713ba10710d7db) and [mobile drivers](https://github.com/RadioFoundry/RadioFoundry/tree/72242ab0cea6bb463863e0fa5aa0bb4f8187b548). The builder reuses the mobile calibration, RF, PTT, squelch and storage drivers and applies [ysf.patch](ysf.patch) for the YSF preset, task stacks, board interfaces and receive-only monitor interlock. For Full, see the [multiboard build instructions](../../md9600/source/README.md#other-full-builds-from-the-same-source).

Port by lyra XE1POC. The D-STAR path includes audio work by [Jeff Gustafson (jeffgus)](https://github.com/jeffgus/DM32-nxdn-p25/releases/tag/v2026.12.13-b50da3a8). RadioFoundry by [The RadioFoundry Authors](AUTHORS) and [contributors](CONTRIBUTORS), [MIT](LICENSE.RadioFoundry). Includes work derived from Open25-DM32 by tylerwatt12. The combined firmware is GPL-3.0-or-later. See [license texts](../../LICENSES/) and [NOTICE](../../../NOTICE).
