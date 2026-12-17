# Se Renta 2.0 · Entorno aislado

La rama dev/supabase-pilot conserva las pantallas originales en legacy y el SDK Firebase para reversión. La ruta nueva no inicializa Firebase. No conectar a producción, publicar ni cambiar DNS. La base de la app es 0e90606. De a331edc se recuperaron VoteButtons y communityConfig. El control efectivo del piloto está en la migración SQL.

## Desarrollo

Node 24, npm, Docker Linux amd64, Chromium. En la nube usa HOME=/workspace/.supahome y npm_config_cache=/workspace/.npm-cache para la CLI. Desde la raíz de la app ejecuta estos comandos en orden.

```sh
npm ci --no-audit --no-fund
bash scripts/stack.sh
node --test tests/community.mjs tests/import.mjs
docker exec -i supabase_db_se-renta-app-web psql -U postgres -d postgres -v ON_ERROR_STOP=1 < tests/roles.sql
npm run build -- --webpack
node scripts/local.mjs
```

Para desarrollo usa node scripts/local.mjs --dev en lugar del servidor compilado. No ejecutes ambos juntos. Con la landing en el puerto 3002 ejecuta node tests/mobile.mjs en otra terminal. La prueba bloquea teselas externas para no depender de OpenStreetMap. El mapa usa teselas públicas en uso interactivo y requiere revisar atribución, política de uso y capacidad antes de cualquier lanzamiento.

En Docker VFS la imagen multicapa de PostgreSQL excede la capacidad disponible. scripts/docker/prepare.sh usa el sistema de archivos oficial por digest y lo importa en una capa con la configuración de arranque original. La etiqueta local identifica una imagen reempaquetada. No subirla a ningún registro. La CLI usa el registro ghcr.io y omite servicios auxiliares. No ejecutar db reset ni stop --no-backup. Al recuperar una base existente, comparar migraciones locales antes de aplicar cambios en local.

## Identidad y permisos

El mapa es público. Para contribuciones se requiere Google en Supabase Auth. En una configuración local privada habilitar auth.external.google y proporcionar SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID y SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET mediante entorno seguro. Registrar el callback de Auth del puerto 54321 en Google y permitir el retorno de la app en 127.0.0.1 puerto 3001, ruta /auth/callback. Solo después habilitar PILOT_GOOGLE_ENABLED=1. La app obtiene la clave publicable local sin copiar claves al repositorio. El rol admin debe estar en app_metadata controlado por servidor. No fiarse de user_metadata ni de un email para asignar permisos.

## Ensayo de datos

1. Mantener una copia íntegra, cifrada y separada de Firestore, Auth, reglas, índices y Storage con manifiesto de objeto, tamaño y SHA-256. Probar restauración en un espacio autorizado aislado. No ejecutar exportaciones facturables o contra producción. La extracción de ensayo no sustituye el respaldo.
2. Cargar una copia desidentificada y autorizada en emuladores para demo-se-renta. Definir FIRESTORE_EMULATOR_HOST y FIREBASE_AUTH_EMULATOR_HOST en loopback IPv4. Ejecutar node scripts/export-emulator.mjs /tmp/copia.json sobre una ruta nueva. El resumen no contiene identidades. Inventariar aparte feedback, metadata/app, huérfanos y objetos.
3. Comparar el digest contra un manifiesto independiente. Con PILOT_DB_PASSWORD local, ejecutar node scripts/import.mjs /tmp/copia.json DIGEST. La transacción por defecto termina en rollback. Solo acepta sujetos Google verificados en ambos extremos. Resolver faltantes manualmente. No importa privilegios ni puntuaciones. El archivo conserva fechas y referencias de usuario. Revisar privacidad antes de cargar descripciones.
4. --commit-local es exclusivo del servidor local en 54322, rechaza diferencias de contadores, imágenes y teléfonos pendientes. Repetir con la misma copia no añade duplicados. Un cambio en una fila de destino aborta la reconciliación de reportes y votos. El ensayo SQL no transfiere archivos. Faltan consentimiento, revisión de datos privados, limpieza EXIF, hash de cada objeto y enlace privado.
5. En un corte futuro exigir prueba de restauración, ventana sin escrituras o captura de cambios, paridad de relaciones, expiraciones, permisos y controles antifraude, conciliación final y aprobación. Si falla algún control, mantener Firebase como origen y la versión anterior como cliente. Antes de revertir tras recibir escrituras nuevas, preservar el delta y reconciliarlo sin sobrescribir registros. No retirar Firebase.
