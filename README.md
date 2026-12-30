# boxhacks

Alojamiento temporal de archivos con enlace directo, en la línea de litterbox. El servidor recibe el
archivo, devuelve el enlace al instante y, en segundo plano, lo cifra y lo guarda en Google Drive.
Los archivos caducan solos (tres días por defecto).

## Cómo funciona

```
navegador / curl ──> nginx ──> servidor Node ──> disco local (spool y caché)
                                    │
                                    └── cola ──> cifrado AES-256-GCM ──> Google Drive
```

- **Subida**: el archivo se escribe en el disco del servidor y el enlace funciona de inmediato. La web
  lo manda en partes de 16 MB, tres a la vez, a través del proxy de Cloudflare (`boxup.hacks.win`): en
  rutas largas o con pérdidas una sola conexión directa al VPS va muy lenta, y Cloudflare recoge los
  datos cerca del usuario. Ese host solo acepta partes; las descargas y `curl -T` van directos al VPS.
- **Sincronización**: una cola cifra cada archivo por bloques de 1 MiB y lo sube a una carpeta propia
  de Drive con un nombre opaco. Cada archivo tiene su clave, guardada envuelta con la clave maestra.
- **Descarga**: se sirve desde el disco local mientras quepa en la caché. Si ya fue desalojado, se lee
  de Drive descifrando solo los bloques pedidos, así que los rangos (saltar en un vídeo) siguen funcionando.
- **Contraseñas**: opcionales por archivo. Se guarda solo un hash scrypt con sal; el navegador recibe, al
  acertar, una cookie firmada de 12 horas que deja de valer si la contraseña cambia. Tras 20 fallos en 15
  minutos se bloquean los intentos de esa IP. Protegen el acceso, no cambian el cifrado: quien administra
  el servidor puede leer los archivos.
- **Limpieza**: un proceso borra lo caducado en disco y en Drive, y desaloja de la caché lo menos usado.

Sin credenciales de Drive el servicio funciona igual, solo con el disco local.

## API

Cada archivo vive en `https://box.hacks.win/<nombre>` y también en `<nombre>.<extensión>`.

```bash
# Subir: responde con el enlace en texto plano
curl -T video.mp4 https://box.hacks.win

# Nombre y caducidad a elegir (30m, 12h, 3d... hasta 7d)
curl -T video.mp4 "https://box.hacks.win/video.mp4?slug=demo&expires=1d"
curl -F slug=demo -F expires=1d -F file=@video.mp4 https://box.hacks.win

# Respuesta en JSON
curl -H "Accept: application/json" -T foto.png https://box.hacks.win
```

```python
import requests
url = requests.put("https://box.hacks.win/foto.png", data=open("foto.png", "rb")).text.strip()
```

### Archivos con contraseña

La contraseña (de 4 a 128 caracteres) viaja en la cabecera `X-Box-Password`, en el campo `password` del
formulario o en el JSON de `POST /api/uploads`. Nunca en la URL, que acaba en historiales y registros.

```bash
# Subir protegido
curl -H "X-Box-Password: clave" -T video.mp4 https://box.hacks.win
curl -F password=clave -F file=@video.mp4 https://box.hacks.win

# Descargar: como contraseña Basic (el usuario da igual) o con la misma cabecera
curl -u :clave -O https://box.hacks.win/video.mp4
curl -H "X-Box-Password: clave" -O https://box.hacks.win/video.mp4

# Poner, cambiar o quitar (null) en un archivo ya subido
curl -X PATCH -H "Authorization: Bearer TOKEN" -d '{"password":"nueva"}' https://box.hacks.win/api/files/video
```

```python
requests.put(url, data=archivo, headers={"X-Box-Password": "clave"})
requests.get(enlace, auth=("", "clave"))
```

Sin contraseña la respuesta es 401 (`password_required`), con una incorrecta 401 (`wrong_password`) y
tras demasiados fallos 429 (`rate_limited`). Cada archivo indica `"protected": true` o `false`.

Para archivos grandes desde la terminal está el script `box.py` (solo biblioteca estándar de Python),
que sube en partes paralelas por Cloudflare como la web:

```bash
curl -O https://box.hacks.win/box.py
python box.py video.mp4 --expires 1d
python box.py video.mp4 --password -    # la pide sin mostrarla
```

La primera subida devuelve un token (cabecera `X-Box-Token`, campo `token` en JSON y cookie en el
navegador). Enviándolo como `Authorization: Bearer <token>` las siguientes subidas quedan agrupadas:

| Método y ruta | Qué hace |
| --- | --- |
| `PUT /<archivo>` o `PUT /api/files/<archivo>` | Sube el cuerpo de la petición. Admite `?slug=` y `?expires=`. |
| `POST /` o `POST /api/files` | Sube por formulario (`file`, `slug`, `expires`, `password`). |
| `GET /<nombre>` | Descarga. Admite `Range` y `?dl` para forzar la descarga. |
| `GET /api/files` | Lista los archivos del token. |
| `GET /api/files/<nombre>` | Datos de un archivo. Si está protegido pide la contraseña, salvo a quien lo subió. |
| `PATCH /api/files/<nombre>` | Cambia el enlace o la contraseña con JSON `{"slug"?, "password"?}` (solo su token). El enlace anterior deja de funcionar. |
| `POST /api/files/<nombre>/unlock` | Comprueba `{"password"}` y entrega la cookie de acceso; lo usa la web. |
| `DELETE /api/files/<nombre>` | Lo borra (solo su token). |
| `GET /api/slugs/<nombre>` | Indica si un nombre está libre. |
| `POST /api/uploads` | Abre una subida troceada. JSON `{name, size, slug?, expires?, password?}`; responde `{id, chunk_bytes, chunks, upload_url}`. |
| `PUT <upload_url>/api/uploads/<id>/chunks/<n>` | Envía la parte `n` (desde 0), en cualquier orden y en paralelo. |
| `POST /api/uploads/<id>/complete` | Cierra la subida y devuelve el archivo, como un `PUT`. |
| `DELETE /api/uploads/<id>` | Cancela una subida troceada. |

Los errores llegan como texto (`error: ...`) o, con `Accept: application/json`, como
`{"error": "codigo", "message": "..."}`.

## Desarrollo

Requiere Node 24 o superior.

```bash
npm install
npm run dev     # http://localhost:8795
npm test
```

La configuración va por variables de entorno; `.env.example` las documenta.

## Estructura

```
src/core       configuración y reglas de dominio (nombres, caducidad, tipos)
src/store      SQLite: esquema y consultas
src/storage    disco local, cifrado, cliente de Drive y lectura unificada
src/services   biblioteca, recepción, cola de sincronización y limpieza
src/http       router, identidad, rutas
web            interfaz sin paso de build; el pixel art se genera en web/assets/js/pixel
deploy         systemd, nginx y scripts de publicación
```

## Conectar Google Drive

1. En [Google Cloud Console](https://console.cloud.google.com/) crea un proyecto, activa la
   **Google Drive API** y crea credenciales OAuth de tipo **Aplicación de escritorio**.
   Publica la pantalla de consentimiento (en modo de prueba el permiso caduca a los siete días).
2. Con `GDRIVE_CLIENT_ID` y `GDRIVE_CLIENT_SECRET` en `.env`, ejecuta `npm run drive:auth`,
   abre el enlace con la cuenta que guardará los archivos y copia el `GDRIVE_REFRESH_TOKEN` que imprime.
3. Pon las tres variables en `/opt/boxhacks/env` del servidor y reinicia: `systemctl restart boxhacks`.

El permiso pedido (`drive.file`) solo da acceso a lo que crea la propia aplicación, dentro de la
carpeta indicada en `GDRIVE_FOLDER`.

## Despliegue

```bash
BOX_SSH=root@servidor deploy/release.sh
```

Publica el commit actual en `/opt/boxhacks`. En la primera ejecución instala un Node propio, crea el
usuario y el servicio `boxhacks`, pide el certificado y configura nginx. El dominio debe apuntar ya al
servidor, sin proxy, para que las subidas grandes no pasen por el límite de Cloudflare.

La clave maestra se genera en `/opt/boxhacks/env`. Sin ella no se puede leer lo guardado en Drive.
