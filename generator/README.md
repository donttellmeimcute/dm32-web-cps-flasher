# Generador del sitio

Scripts que construyen este sitio a partir del árbol derivado del firmware
([DM32-nxdn-p25](https://github.com/donttellmeimcute/DM32-nxdn-p25), `build/radiofoundry-p25/site`) con el
generador de RadioFoundry. Se ejecutan en Linux/WSL con el árbol ya compilado:

- `gen.sh`: empaqueta la imagen con `tools/release.py` (rechaza imágenes con códec), adapta el generador a la DM-32UV
  (`patch_tree.py`, `build_dm32.py`, `templates/`, `i18n/`) y escribe el sitio. Variables: `SRC`, `BUILD`, `OUT`, `W`.
  Con `DIST` (la carpeta de una release del CI de DM32-nxdn-p25: `.bin`, `.json`, `SHA256SUMS`) no empaqueta nada y
  usa esa imagen tal cual; así se genera desde la base actual (`SRC` = su árbol `build/current`).
- `test.sh`: tests JS del sitio (`site/tests`) sobre el árbol original, el adaptado y la salida recortada.
- `adapt_tests.py`: adapta en la copia de prueba los textos del aviso AMBE (DMR/NXDN) y los dos idiomas del sitio. Solo se omiten cuatro comprobaciones de la interfaz de compilación personalizada que este flasher no ofrece; el árbol original las ejecuta. `test.sh` devuelve error si falla cualquier prueba aplicable.
- `test_p25_data.py` y `test_updates.mjs`: verifican que las funciones anunciadas coincidan con la imagen y que una instalación posterior en la misma pestaña consulte y verifique la versión nueva.
- `audit.py SITIO CODEC_BIN`: comprueba que ningún archivo del sitio contiene bytes del códec AMBE.
- `p25_data.py SITIO`: da nombre y ayuda a las funciones P25/NXDN en `data/features.json` y las añade a las variantes
  de la DM-32UV en `data/radios.json` (el árbol de RadioFoundry no las trae). `gen.sh` lo ejecuta.

`gen.sh` copia el sitio nuevo **encima** del repositorio (ya no lo borra: `.git`, `android/` y `generator/` se quedan) y
conserva el CSS del repositorio (`static/css`, el aspecto propio). La pestaña de Throne y los textos de voz/códec del
flasher salen de `templates/base.html` e `i18n/`.

`gen.sh` copia `repo/` (README, LICENSE, NOTICE, `tools/set_firmware.py`) sobre la salida; en este repositorio esos
archivos están en la raíz. Para cambiar solo la imagen basta `tools/set_firmware.py`.

## Capa Bluetooth de la DM-36

`static/js/codeplug/bluetooth.js` adapta el servicio de datos ET25 a la interfaz de flujo del CPS.
`bluetooth-cps.patch` contiene los cambios en el editor, el transporte, el cliente rápido y el enlace compartido.
`tools/sync_cps.py` verifica el ZIP publicado antes de aplicar esa capa mediante `tools/bluetooth_cps.py` y ejecutar
las pruebas sobre los módulos exactos que se publicarán. Una actualización incompatible del editor detiene la
sincronización para revisar el parche. El digest del ZIP original se conserva en `data/cps-release.json`;
`editor_digest` identifica el árbol resultante dentro de `static/cps/`, donde las importaciones relativas no necesitan
otro hash de consulta.

Para modificar la capa, actualiza los cuatro módulos fuente y vuelve a generar el parche:

```sh
git diff -- static/js/codeplug/transport.js static/js/codeplug/fastlink.js static/js/editor/app.js static/js/flasher/link.js > generator/bluetooth-cps.patch
```

Ese comando toma como base la versión de Git anterior a la capa; para cambios posteriores, conserva esa base al
regenerar el parche. Después instala el editor desde el ZIP verificado con `tools/sync_cps.py`. Para añadir la capa al
editor actual o actualizar solo el adaptador Bluetooth y sus traducciones:

```sh
python3 tools/bluetooth_cps.py
node --test tests/*.test.mjs generator/bluetooth-cps.test.mjs generator/optional-read-pin.test.mjs
python3 tools/offline_zip.py
python3 tools/make_pwa.py --worker-only
```

Las pruebas incluyen notificaciones fragmentadas, escrituras serializadas, pérdida de conexión, límites de colas,
lectura/escritura/verificación de codeplug por GATT simulado y la ventana de una sola petición del CPS rápido.
La comprobación con un radio físico sigue pendiente. El flasher no usa este transporte.
