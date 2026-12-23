# Se Renta 2.0 · Entorno aislado
**Fase 3.** Para el destino privado seguir [cloud/README.md](cloud/README.md). No ejecutar el ensayo histórico ni conectar Firebase. La guía local de fases anteriores solo aplica al entorno aislado. Las reglas adicionales de invitación se prueban con scripts/test-private.sh y se instalan únicamente con el lote completo.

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

## Fase 2 · panel y controles de confianza

En una base de desarrollo existente revisa el historial antes de ejecutar `npx -y supabase@3.7.0 migration up --local`. Las migraciones 20261218 conservan los datos y bloquean el avance si encuentran premios antiguos sin testigos suficientes para reconstruir su historial. Reconciliar esos casos requiere una decisión humana. No reiniciar ni vaciar para saltar esa protección.

El panel aparece al iniciar sesión con rol admin de servidor. Usa el buscador compartido por identificador, alias o texto. Cada sección pagina en grupos de 25. Una cuenta restringida no puede reportar ni votar. Una suspensión bloquea también las operaciones de miembro. Los administradores no pueden sancionarse, asignar privilegios ni editar puntos directamente. El panel conserva motivos, versiones y referencias privadas. No escribir nombres, teléfonos, expedientes ni documentos como motivo.

- Los umbrales y puntos se fijan por versión del reporte. Los límites operativos y la presentación de insignias se aplican al guardar. Restaurar genera una nueva versión. Las opciones de pausa no incluyen alertas de fraude, apelaciones ni controles de privacidad. Los avisos son internos.
- Una confirmación aporta evidencia para reputación solo si al votar la cuenta ya tenía la antigüedad exigida. Se excluyen apoyos recíprocos y rutas inversas de dos pasos durante 90 días, apoyo repetido al mismo autor y parejas recurrentes durante 30 días. Se conserva la relación aunque se retire la señal. La ausencia de coincidencias no certifica independencia. La persona revisora debe verificar fuera del mapa la autenticidad de la evidencia. Los casos duplicados por precio y punto aproximado en 30 días pueden requerir revisión adicional.
- La aceptación captura testigos y peso. Solo los eventos vigentes cuentan para puntos, extensión futura e insignias. La revocación se registra una sola vez. Se puede retirar el reconocimiento sin ocultar la vivienda. La pérdida de testigos válidos, una sanción de un participante, una revisión negativa o el rechazo de una apelación pueden invalidar el evento. Una restitución del anuncio no vuelve a otorgar puntos. No hay transferencia de reputación a servicios.
- Las escrituras de confianza se serializan en un bloqueo transaccional para este piloto. Antes de ampliar, medir contención y revisar un diseño por componente del grafo. Los votos de riesgo no sancionan automáticamente a la persona. El sistema no verifica documentos, imágenes ni titularidad y no emplea geolocalización de dispositivos para inferir identidad.
- La búsqueda usa rectángulos aproximados y texto literal sin distinguir mayúsculas. El precio desconocido queda fuera al establecer un límite. Cada página muestra hasta 50 ubicaciones. Cambiar una ficha con señales o un caso requiere revisión en lugar de reemplazar la evidencia. La lectura pública no incluye identidades de votantes.

### Verificación reproducible

Con Node 24 y dependencias instaladas, ejecutar `bash scripts/check-pilot.sh` para lint del piloto, tipos y suites PGlite. Para la batería completa, iniciar la pila y los dos servidores descritos arriba y usar `bash scripts/check-pilot.sh --integration`. Se prueban permisos y evidencia con transacciones revertidas, 2.000 reportes sintéticos, dos escritores y un observador, interfaz pública y panel con datos simulados. Las secuencias de PostgreSQL pueden avanzar durante un rollback. Usar exclusivamente la instancia aislada. La prueba de Chromium requiere /usr/bin/chromium. No hay sesión OAuth real en las pruebas.

Los archivos .github/workflows/pilot.yml de ambos repositorios solo admiten invocación explícita o reutilización. Exigen la rama dev/supabase-pilot, permisos de lectura y un ejecutor efímero privado con etiqueta se-renta-isolated, Linux x64, Node 24, Docker sin datos previos y Chromium. No usar un ejecutor persistente con acceso a secretos o producción. El flujo de app usa APP_ONLY=1 y omite la landing del otro repositorio. En local se comprueban ambas. GitHub requiere el workflow en la rama predeterminada para habilitar el despacho manual. No fusionar el piloto para habilitar CI.

### Revisión de casos y correcciones · 19 de diciembre

La migración 20261219000100 separa cuatro decisiones. Las resoluciones de un trámite no sustituyen a las demás.

| Trámite | Quién solicita | Condiciones de resolución |
| --- | --- | --- |
| Visibilidad de vivienda | Autor de una ficha retirada o en revisión | Moderación independiente. Restituir la ficha no devuelve puntos. |
| Reconocimiento retirado | Autor, una vez por retiro | Quien revisa no puede ser autor, votante, responsable de la aprobación original ni de la revocación. Se revalidan señales actuales, testigos originales, estado del reporte y cuentas. El saldo se deriva del último evento del historial. |
| Restricción o suspensión | Titular con sesión de Google y registro de la medida | La solicitud sigue disponible bajo suspensión. Solo se admite una por medida. Una persona distinta de quien la impuso puede aceptarla. Recuperar acceso no repone puntos. |
| Corrección | Autor de un reporte vigente y con evidencia previa | Los positivos no se transfieren. Tras la aceptación se archiva la versión anterior sin borrar sus datos y se abre otra con la misma ubicación y vencimiento. Si hay alertas de riesgo, inactividad o apelación pública pendiente, debe resolverse primero. Una misma propiedad no puede acumular reconocimientos por sus correcciones. |

En el panel, abrir Solicitudes de revisión. El equipo ve hasta 100 pendientes por antigüedad. Cada persona ve hasta 50 solicitudes propias. No compartir las referencias privadas con otras personas. Las resoluciones no son reintentables una vez cerradas. Si las cuentas tienen medidas históricas sin registro de auditoría, revisar manualmente antes de abrir el piloto. La recuperación de una cuenta de Google inaccesible requiere un canal externo. Para separación completa de responsabilidades preparar al menos tres revisores distintos, además de los votantes de prueba.
