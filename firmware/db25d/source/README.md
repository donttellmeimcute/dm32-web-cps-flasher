# Radioddity DB25-D PRO · C4FM / YSF · v26.12b14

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
python3 firmware/db25d/source/build.py --work build/db25d-ysf --out dist/db25d
python3 tools/languages/build.py --board db25d --variant ysf --tree build/db25d-ysf/firmware --out dist/languages
node --test generator/multiboard-auto.test.mjs
```

[Provenance](../ysf-provenance.json) pins the [digital voice source](https://github.com/donttellmeimcute/DM32-nxdn-p25/tree/ec37333f34570fe66c6a3d1bc080d60f5731c3b0), [RadioFoundry core](https://github.com/RadioFoundry/RadioFoundry/tree/e89121e97a314f0ddd0475f848713ba10710d7db) and [mobile drivers](https://github.com/RadioFoundry/RadioFoundry/tree/72242ab0cea6bb463863e0fa5aa0bb4f8187b548). The builder reuses the mobile calibration, RF, PTT, squelch and storage drivers and applies [ysf.patch](ysf.patch) for the YSF preset, task stacks, board interfaces and receive-only monitor interlock. For Full, see the [multiboard build instructions](../../md9600/source/README.md#other-full-builds-from-the-same-source).

Port by lyra XE1POC. RadioFoundry by [The RadioFoundry Authors](AUTHORS) and [contributors](CONTRIBUTORS), [MIT](LICENSE.RadioFoundry). Includes work derived from Open25-DM32 by tylerwatt12. The combined firmware is GPL-3.0-or-later. See [license texts](../../LICENSES/) and [NOTICE](../../../NOTICE).
